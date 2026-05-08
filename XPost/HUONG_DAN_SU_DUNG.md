# XPost Platform — Hướng Dẫn Cài Đặt & Sử Dụng Chi Tiết

> Đọc theo thứ tự từ trên xuống dưới. Mỗi mục đều có ví dụ cụ thể.

---

## Hiểu Cách Hệ Thống Lấy Dữ Liệu Google

> Đọc mục này trước — hiểu đúng luồng sẽ giúp bạn setup không bị lạc.

Nhiều người nghĩ: *"Setup Google xong thì giao diện tự gọi URL Google ra dữ liệu"* — **không phải vậy.**

### Luồng thực tế có 4 tầng:

```
┌─────────────────────────────────────────────────────────────────────┐
│  TẦNG 1             TẦNG 2                TẦNG 3        TẦNG 4      │
│  Google             XPost Backend         Database      Giao diện   │
│  (nguồn gốc)        (.NET API)            (SQL Server)  (React)     │
│                                                                      │
│  Search Console ──► Dùng token      ────► Lưu dữ liệu ──► Hiện lên │
│  GA4            ──► gọi Google API  ────► vào bảng    ──► màn hình  │
│                     → kéo data về         GscMetrics                │
│                                           Ga4Metrics                 │
└─────────────────────────────────────────────────────────────────────┘
```

### Giải thích từng tầng:

**Tầng 1 — Google (nguồn dữ liệu thô):**
Google nắm giữ toàn bộ dữ liệu Search Console (clicks, impressions...) và GA4 (sessions, users...). Không ai được lấy trực tiếp nếu chưa xác thực.

**Tầng 2 — XPost Backend (.NET) — trung gian quan trọng nhất:**
Đây là nơi xử lý logic. Backend XPost:
1. Nhận OAuth token của user (sau khi user đăng nhập Google)
2. Dùng token đó gọi thẳng Google API (Search Console API, GA4 API)
3. Nhận JSON data từ Google
4. Xử lý, tính toán, chuẩn hóa
5. Lưu vào SQL Server database

**Tầng 3 — Database (SQL Server) — lưu gì?**

SQL Server **không lưu raw log từng request người dùng**. Chỉ lưu số liệu tổng hợp:

| Bảng | Lưu gì | Ví dụ |
|------|--------|-------|
| `GscSites` | Danh sách site GSC bạn quản lý | `https://example.com` |
| `GscMetrics` | Clicks/Impressions/CTR/Position theo ngày, từ khoá, trang | Ngày 01/05: 150 clicks, keyword "tour Đà Nẵng" |
| `Ga4Properties` | Danh sách GA4 property | "My Website (G-XXXXXXX)" |
| `Ga4Metrics` | Sessions/Users/PageViews theo ngày, kênh, thiết bị | Ngày 01/05: 500 sessions, Organic=300 |

1 site GSC với 100 từ khóa × 365 ngày ≈ ~36,500 rows/năm — rất nhỏ với SQL Server.

**Tầng 4 — Giao diện React (frontend):**
Frontend **không bao giờ gọi trực tiếp Google**. Frontend chỉ gọi API của XPost backend:
```
Frontend  →  GET /api/marketing/gsc/summary/xxx  →  Backend đọc Database  →  trả JSON về Frontend
```

### Vì sao không gọi thẳng Google từ Frontend?

| Lý do | Giải thích |
|-------|-----------|
| **Bảo mật** | Token Google không được lộ ra browser — dễ bị đánh cắp |
| **Rate limit** | Google giới hạn 25,000 requests/ngày — backend quản lý tốt hơn |
| **Lưu lịch sử** | Frontend không có database — phải qua backend để lưu |
| **Tính toán** | Tính CTR, % thay đổi, ranking... cần xử lý ở server |
| **Offline sync** | Worker Service sync tự động kể cả khi không có ai mở giao diện |

### Những gì bạn cần setup để luồng hoạt động:

```
1. Google Cloud Console   → Tạo ClientId + ClientSecret
                            (để XPost backend được phép xác thực với Google)
         ↓
2. appsettings.json       → Điền ClientId + ClientSecret vào đây
                            (backend đọc config này để biết dùng app nào)
         ↓
3. Chạy XPost             → Backend + Frontend khởi động
         ↓
4. Đăng nhập Google       → User ủy quyền → Backend nhận token → Lưu DB
         ↓
5. Sync Data              → Backend dùng token gọi Google → Lưu data → Hiện lên giao diện
```

---

## Luồng Đồng Bộ Dữ Liệu GSC & GA4 Chi Tiết

### Bước 1 — Kết nối Google (1 lần duy nhất)

Bạn connect tài khoản Google → lưu `access_token` + `refresh_token` vào bảng `GoogleConnections`.

```
Bạn click "Connect Google"
     ↓
Google hỏi: "XPost xin quyền đọc Search Console và GA4 — cho phép không?"
     ↓
Bạn đồng ý → Google cấp code
     ↓
Backend đổi code lấy token → Lưu vào bảng GoogleConnections
     ↓ (từ đây trở đi XPost tự động làm việc không cần bạn đăng nhập lại)
```

### Bước 2 — Khám phá danh sách site/property (tự động)

Worker tự gọi Google API để lấy danh sách site GSC và GA4 property mà tài khoản bạn có quyền → lưu vào bảng `GscSites` và `Ga4Properties`.

**Thêm site mới trên Google** → lần sync tiếp theo Worker tự phát hiện và thêm vào DB.
**Bị xóa khỏi trang** → DB **không tự xóa**, chỉ ngừng cập nhật dữ liệu mới.

### Bước 3 — Đồng bộ metrics (mỗi 6 giờ tự động)

Với mỗi site/property đã biết → Worker gọi API → lấy số liệu → ghi vào `GscMetrics`/`Ga4Metrics`.

Code kiểm tra từng ngày: nếu chưa có thì `INSERT`, đã có thì `UPDATE` — không tạo duplicate.

### Khi mất quyền quản lý một site:

```
Mất quyền GSC site
       ↓
Google API trả về lỗi 403 hoặc không trả về site đó nữa
       ↓
Worker bỏ qua, ghi log lỗi, tiếp tục với site khác
       ↓
GscSite vẫn còn trong DB
GscMetrics lịch sử vẫn còn
Không có dữ liệu mới được thêm vào
```

**Nếu bạn disconnect tài khoản Google trong UI** → xóa `GoogleConnection` → cascade xóa toàn bộ:
```
GoogleConnection bị xóa
       ↓ cascade
GscSite bị xóa (tất cả site liên kết)
       ↓ cascade
GscMetric bị xóa (toàn bộ dữ liệu metrics)
```

> Đây là hành vi có chủ đích: dữ liệu không có nguồn token để cập nhật thì giữ lại cũng vô nghĩa.

---

## Code Thực Tế — Xem Luồng Hoạt Động Như Thế Nào

> Phần này cho bạn thấy chính xác từng dòng code thực hiện điều gì.

---

### BƯỚC 1: Frontend xin URL đăng nhập Google

**File:** `src/XPost.Frontend/src/pages/marketing/GoogleConnect.tsx`

```typescript
// Khi user click "Connect Google Account"
const handleConnect = async () => {
    // Frontend gọi backend XPost — KHÔNG gọi Google trực tiếp
    const res = await api.get('/marketing/google/auth-url');

    // Backend trả về URL của Google, frontend chỉ redirect tới đó
    window.location.href = res.data.url;
};
```

**File:** `src/XPost.WebAPI/Program.cs` (dòng 465)

```csharp
// Backend tạo URL đăng nhập Google từ ClientId trong appsettings.json
marketing.MapGet("/google/auth-url", (IGoogleAuthService authService, ClaimsPrincipal user) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? "";
    var state  = Convert.ToBase64String(Encoding.UTF8.GetBytes(userId));
    return Results.Ok(new { url = authService.GetAuthorizationUrl(state) });
});
```

**File:** `src/XPost.Infrastructure/Services/GoogleAuthService.cs` (dòng 34)

```csharp
public string GetAuthorizationUrl(string state)
{
    // Xin quyền đọc Search Console + Analytics
    var scopes = "openid email profile " +
                 "https://www.googleapis.com/auth/webmasters " +
                 "https://www.googleapis.com/auth/analytics.readonly";

    return "https://accounts.google.com/o/oauth2/v2/auth" +
        $"?client_id={_clientId}" +        // đọc từ appsettings.json
        $"&redirect_uri={_redirectUri}" +
        $"&response_type=code" +
        $"&scope={scopes}" +
        $"&access_type=offline" +          // xin refresh_token để tự làm mới
        $"&prompt=consent";
}
```

---

### BƯỚC 2: Google redirect về, backend nhận token

**File:** `src/XPost.WebAPI/Program.cs` (dòng 488)

```csharp
marketing.MapPost("/google/callback", async (ConnectGoogleRequest request, ...) =>
{
    // 1. Đổi code → access_token + refresh_token
    var result = await authService.ExchangeCodeAsync(request.Code);

    // 2. Lưu token vào database (bảng GoogleConnections)
    var connection = new GoogleConnection
    {
        UserId        = userId,
        GoogleEmail   = userInfo.Email,
        AccessToken   = result.AccessToken,   // hết hạn sau 1 giờ
        RefreshToken  = result.RefreshToken,  // dùng để tự làm mới
        TokenExpiresAtUtc = result.ExpiresAtUtc,
    };
    db.GoogleConnections.Add(connection);
    await db.SaveChangesAsync();
    // → Từ đây XPost có thể gọi Google API bất cứ lúc nào
});
```

---

### BƯỚC 3: Sync dữ liệu — Backend gọi Google API

**File:** `src/XPost.Infrastructure/Services/GoogleSearchConsoleService.cs` (`SyncMetricsAsync`)

```csharp
// Với mỗi ngày trong khoảng startDate → endDate:
// 1. Gọi Google Search Console API lấy tổng clicks/impressions/CTR/position
// 2. Gọi tiếp để lấy top từ khoá + top trang (tối đa 5000 rows mỗi lần)
// 3. Upsert vào bảng GscMetrics

// Kiểm tra duplicate trước khi ghi:
var existing = await _db.GscMetrics.FirstOrDefaultAsync(m =>
    m.GscSiteId == siteId && m.Date == row.Date.Value &&
    m.Query == row.Query && m.Page == row.Page);

if (existing == null)
    _db.GscMetrics.Add(new GscMetric { ... });  // Ngày mới → thêm mới
else
    existing.Clicks = row.Clicks; ...            // Đã có → cập nhật
```

---

### BƯỚC 4: Frontend đọc dữ liệu từ database qua backend

```typescript
// GscReport.tsx — lấy data từ SQL Server qua backend, không phải Google
const loadSummary = async () => {
    const res = await api.get(`/marketing/gsc/summary/${selectedSite}?from=${from}&to=${to}`);
    setSummary(res.data);
    // res.data đọc từ SQL Server → backend tính toán → trả JSON → React vẽ biểu đồ
};
```

---

### BƯỚC 5: Worker tự động sync không cần user mở giao diện

**File:** `src/XPost.WorkerServices/Workers/MarketingSyncWorker.cs`

```csharp
public class MarketingSyncWorker : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // GSC: sync mỗi 6 giờ
        var gscTask = RunLoopAsync("GSC Sync", TimeSpan.FromHours(6),
            async sp => await sp.GetRequiredService<MarketingJobService>().SyncAllGscMetricsAsync(),
            stoppingToken);

        // GA4: sync mỗi 6 giờ, bắt đầu trễ 10 phút để không gọi Google cùng lúc
        var ga4Task = RunLoopAsync("GA4 Sync", TimeSpan.FromHours(6),
            async sp => {
                await Task.Delay(TimeSpan.FromMinutes(10), stoppingToken);
                await sp.GetRequiredService<MarketingJobService>().SyncAllGa4MetricsAsync();
            },
            stoppingToken);

        await Task.WhenAll(gscTask, ga4Task);
        // Chạy mãi trong nền, kể cả khi không ai mở trình duyệt
    }
}
```

---

### Sơ đồ file tương ứng với từng bước

```
Bước 1 — Xin URL đăng nhập
  Frontend:  src/XPost.Frontend/src/pages/marketing/GoogleConnect.tsx
  Backend:   src/XPost.WebAPI/Program.cs                              (route /google/auth-url)
  Service:   src/XPost.Infrastructure/Services/GoogleAuthService.cs   (GetAuthorizationUrl)

Bước 2 — Nhận token sau đăng nhập
  Frontend:  src/XPost.Frontend/src/pages/marketing/GoogleCallback.tsx
  Backend:   src/XPost.WebAPI/Program.cs                              (route /google/callback)
  Service:   src/XPost.Infrastructure/Services/GoogleAuthService.cs   (ExchangeCodeAsync)
  Lưu vào:   Database → bảng GoogleConnections

Bước 3 — Sync dữ liệu từ Google
  Backend:   src/XPost.WebAPI/Program.cs                              (route /gsc/sync-metrics, /ga4/sync-metrics)
  Service:   src/XPost.Infrastructure/Services/GoogleSearchConsoleService.cs (SyncMetricsAsync)
             src/XPost.Infrastructure/Services/GoogleAnalyticsService.cs     (SyncMetricsAsync)
  Lưu vào:   Database → bảng GscMetrics, Ga4Metrics

Bước 4 — Giao diện đọc dữ liệu
  Frontend:  src/XPost.Frontend/src/pages/marketing/GscReport.tsx
             src/XPost.Frontend/src/pages/marketing/Ga4Report.tsx
  Backend:   src/XPost.WebAPI/Program.cs                              (route /gsc/summary, /ga4/summary)
  Đọc từ:    Database → bảng GscMetrics, Ga4Metrics

Bước 5 — Tự động sync nền
  Worker:    src/XPost.WorkerServices/Workers/MarketingSyncWorker.cs
             src/XPost.WorkerServices/Workers/TokenRefreshWorker.cs
  Config:    src/XPost.WorkerServices/appsettings.json
```

---

## Mục Lục

1. [Yêu cầu phần mềm](#1-yêu-cầu-phần-mềm)
2. [Cài đặt Database (SQL Server)](#2-cài-đặt-database-sql-server)
3. [Cấu hình file appsettings.json](#3-cấu-hình-file-appsettingsjson)
4. [Tạo JWT Secret Key](#4-tạo-jwt-secret-key)
5. [Lấy Google API — OAuth 2.0 (Search Console + GA4)](#5-lấy-google-api--oauth-20-search-console--ga4)
6. [Cấu hình Gmail để gửi email báo cáo](#6-cấu-hình-gmail-để-gửi-email-báo-cáo)
7. [Lấy OpenRouter API Key (AI sinh nội dung)](#7-lấy-openrouter-api-key-ai-sinh-nội-dung)
8. [Chạy dự án lần đầu](#8-chạy-dự-án-lần-đầu)
9. [Kết nối Google & xem dữ liệu](#9-kết-nối-google--xem-dữ-liệu)
10. [Lịch báo cáo tự động](#10-lịch-báo-cáo-tự-động)
11. [Cài Worker Services chạy nền](#11-cài-worker-services-chạy-nền)
12. [Xử lý lỗi thường gặp](#12-xử-lý-lỗi-thường-gặp)

---

## 1. Yêu Cầu Phần Mềm

| Phần mềm | Phiên bản | Link tải |
|----------|-----------|---------|
| **.NET SDK** | 10.0+ | https://dotnet.microsoft.com/download |
| **SQL Server** | Express 2019+ (miễn phí) | https://www.microsoft.com/sql-server/sql-server-downloads |
| **SQL Server Management Studio** | Bất kỳ | https://aka.ms/ssmsfullsetup |
| **Node.js** | 20 LTS+ | https://nodejs.org |

**Kiểm tra đã cài đúng chưa:**
```powershell
dotnet --version     # Phải ra: 10.x.x
node --version       # Phải ra: v20.x.x
```

---

## 2. Cài Đặt Database (SQL Server)

### Bước 2.1 — Tìm tên SQL Server instance

Mở SSMS → nhìn ô **Server name** trong popup Connect to Server:
```
LAPTOP-K91T0OHE\SQLEXPRESS01   ← tên máy\tên instance
localhost\SQLEXPRESS            ← cài mặc định
.\SQLEXPRESS                    ← dấu chấm = máy hiện tại
```

### Bước 2.2 — Cập nhật Connection String

Mở `src/XPost.WebAPI/appsettings.json`:

```json
"ConnectionStrings": {
  "DefaultConnection": "Server=TEN_SERVER_CUA_BAN\\INSTANCE;Database=XPost;Integrated Security=true;TrustServerCertificate=True;MultipleActiveResultSets=true"
}
```

> **Lưu ý:** Dấu `\\` trong JSON tương đương `\` trong tên server.

### Bước 2.3 — Tạo Database & Chạy Migration

```powershell
cd src\XPost.WebAPI
dotnet ef database update
```

Nếu báo "dotnet-ef not found":
```powershell
dotnet tool install --global dotnet-ef
dotnet ef database update
```

### Bước 2.4 — Cập nhật Connection String cho WorkerServices

Mở `src/XPost.WorkerServices/appsettings.json` — điền **đúng tên server** (giống bước 2.2).

### Bước 2.5 — Cấp quyền SQL Server cho Worker Service (BẮT BUỘC)

Worker Service chạy dưới account `NT AUTHORITY\SYSTEM`. Nếu connection string dùng `Integrated Security=true`, account này cần được cấp quyền vào database.

**Nếu không làm bước này: Worker chạy nhưng không đọc/ghi được DB — không sync dữ liệu, không gửi email.**

Mở PowerShell và chạy:

```powershell
Add-Type -AssemblyName System.Data
$conn = New-Object System.Data.SqlClient.SqlConnection("Server=TEN_SERVER_CUA_BAN\INSTANCE;Database=master;Integrated Security=true;TrustServerCertificate=True")
$conn.Open()

$cmds = @(
    "IF NOT EXISTS (SELECT 1 FROM sys.server_principals WHERE name = 'NT AUTHORITY\SYSTEM') CREATE LOGIN [NT AUTHORITY\SYSTEM] FROM WINDOWS",
    "USE XPost; IF NOT EXISTS (SELECT 1 FROM sys.database_principals WHERE name = 'NT AUTHORITY\SYSTEM') CREATE USER [NT AUTHORITY\SYSTEM] FOR LOGIN [NT AUTHORITY\SYSTEM]",
    "USE XPost; ALTER ROLE db_datareader ADD MEMBER [NT AUTHORITY\SYSTEM]",
    "USE XPost; ALTER ROLE db_datawriter ADD MEMBER [NT AUTHORITY\SYSTEM]",
    "USE XPost; GRANT EXECUTE TO [NT AUTHORITY\SYSTEM]"
)

foreach ($sql in $cmds) {
    $cmd = $conn.CreateCommand()
    $cmd.CommandText = $sql
    $cmd.ExecuteNonQuery() | Out-Null
    Write-Host "OK: $sql"
}
$conn.Close()
Write-Host "Done"
```

> **Lý do:** Windows Service mặc định chạy dưới `LocalSystem` = `NT AUTHORITY\SYSTEM`. SQL Server dùng Windows Authentication (`Integrated Security=true`) nên cần cấp quyền cho account này.

---

## 3. Cấu Hình File appsettings.json

**File chính:** `src/XPost.WebAPI/appsettings.json`

```json
{
  "ConnectionStrings": {
    "DefaultConnection": "Server=.\\SQLEXPRESS;Database=XPost;Integrated Security=true;TrustServerCertificate=True;MultipleActiveResultSets=true"
  },

  "AppConfig": {
    "ApiBaseUrl": "http://localhost:5243",
    "FrontendUrl": "http://localhost:5173"
  },

  "Jwt": {
    "Key": "XPost-Super-Secret-Key-2024-Minimum-32-Characters!",
    "Issuer": "XPostPlatform",
    "Audience": "XPostUsers"
  },

  "Google": {
    "ClientId": "123456789-abcdef.apps.googleusercontent.com",
    "ClientSecret": "GOCSPX-xxxxxxxxxxxxxxxxxxxxx",
    "RedirectUri": "http://localhost:5173/marketing/google/callback",
    "SearchConsoleScope": "Full"
  },

  "EmailSettings": {
    "SmtpServer": "smtp.gmail.com",
    "SmtpPort": 587,
    "SenderName": "XPost Platform",
    "SenderEmail": "your-email@gmail.com",
    "SmtpUsername": "your-email@gmail.com",
    "SmtpPassword": "xxxx xxxx xxxx xxxx"
  },

  "OpenRouter": {
    "ApiKey": "sk-or-v1-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
    "Model": "nvidia/nemotron-3-super-120b-a12b:free"
  }
}
```

> Google và Email là bắt buộc cho chức năng Marketing & Báo cáo.

---

## 4. Tạo JWT Secret Key

JWT Key dùng để ký token đăng nhập. Cần tối thiểu 32 ký tự.

**Tạo bằng PowerShell:**
```powershell
[System.Convert]::ToBase64String([System.Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
```

**Điền vào appsettings.json:**
```json
"Jwt": {
  "Key": "DAN_CHUOI_BAN_VUA_TAO_VAO_DAY",
  "Issuer": "XPostPlatform",
  "Audience": "XPostUsers"
}
```

---

## 5. Lấy Google API — OAuth 2.0 (Search Console + GA4)

### 5.1 — Tạo Google Cloud Project

1. Truy cập: **https://console.cloud.google.com**
2. Click tên project hiện tại → **NEW PROJECT**
3. Đặt tên `XPost` → **CREATE**

### 5.2 — Bật 3 Google APIs

Vào **APIs & Services → Library**, bật đủ 3 API:

1. `Google Search Console API`
2. `Google Analytics Data API`
3. `Google Analytics Admin API`

### 5.3 — Cấu Hình OAuth Consent Screen

1. Vào **APIs & Services → OAuth consent screen**
2. Chọn **External** → **CREATE**
3. Tab **App information:** Điền tên app + email liên hệ → **SAVE AND CONTINUE**
4. Tab **Scopes:** Thêm 3 scope:
   ```
   https://www.googleapis.com/auth/webmasters.readonly
   https://www.googleapis.com/auth/analytics.readonly
   https://www.googleapis.com/auth/analytics
   ```
5. Tab **Test users** (QUAN TRỌNG): Thêm email Google bạn sẽ dùng để kết nối
6. Click **BACK TO DASHBOARD**

> App đang ở trạng thái **Testing** — chỉ email trong danh sách Test users mới đăng nhập được.

### 5.4 — Tạo OAuth Client ID & Client Secret

1. Vào **APIs & Services → Credentials → + CREATE CREDENTIALS → OAuth client ID**
2. **Application type:** `Web application`
3. **Authorized redirect URIs:** thêm `http://localhost:5173/marketing/google/callback`
4. Click **CREATE**

Copy **Client ID** và **Client Secret** → điền vào `appsettings.json`:

```json
"Google": {
  "ClientId": "781528449636-xxxxxxxxxxxx.apps.googleusercontent.com",
  "ClientSecret": "GOCSPX-xxxxxxxxxxxxxxxxxxxxxxx",
  "RedirectUri": "http://localhost:5173/marketing/google/callback",
  "SearchConsoleScope": "Full"
}
```

> `RedirectUri` phải **khớp chính xác** với URI đã đăng ký. Sai 1 ký tự → lỗi `redirect_uri_mismatch`.

### 5.5 — Cập nhật appsettings.json cho WorkerServices

Copy section Google giống hệt WebAPI vào `src/XPost.WorkerServices/appsettings.json`.

### 5.6 — Xác minh website trên Google Search Console

1. Truy cập: **https://search.google.com/search-console**
2. **Add property** → nhập URL website
3. Xác minh quyền sở hữu (HTML file, HTML tag, GA4, hoặc DNS)
4. Đợi vài ngày để Search Console thu thập dữ liệu ban đầu

### 5.7 — Tạo GA4 Property

1. Truy cập: **https://analytics.google.com → Admin → Create property**
2. Điền tên, timezone Vietnam, currency VND
3. Tạo **Web stream** → nhập URL website
4. Cài code tracking vào `<head>` website:
   ```html
   <script async src="https://www.googletagmanager.com/gtag/js?id=G-XXXXXXXXXX"></script>
   <script>
     window.dataLayer = window.dataLayer || [];
     function gtag(){dataLayer.push(arguments);}
     gtag('js', new Date());
     gtag('config', 'G-XXXXXXXXXX');
   </script>
   ```

> GA4 cần **24-48 giờ** để bắt đầu thu thập dữ liệu.

---

## 6. Cấu Hình Gmail Để Gửi Email Báo Cáo

### Bước 6.1 — Bật 2-Step Verification

1. Vào: **https://myaccount.google.com/security**
2. Tìm **"2-Step Verification"** → bật lên

### Bước 6.2 — Tạo App Password

1. Vào: **https://myaccount.google.com/security → App passwords**
2. Đặt tên `XPost` → **Create**
3. Copy mật khẩu **16 ký tự** ngay (chỉ hiện 1 lần)

### Bước 6.3 — Điền vào appsettings.json

```json
"EmailSettings": {
  "SmtpServer": "smtp.gmail.com",
  "SmtpPort": 587,
  "SenderName": "XPost Platform",
  "SenderEmail": "your-gmail@gmail.com",
  "SmtpUsername": "your-gmail@gmail.com",
  "SmtpPassword": "xxxx xxxx xxxx xxxx"
}
```

Cập nhật tương tự trong `src/XPost.WorkerServices/appsettings.json`.

> `SmtpPassword` là App Password 16 ký tự — **không phải** mật khẩu Gmail thường.

---

## 7. Lấy OpenRouter API Key (AI Sinh Nội Dung)

1. Truy cập: **https://openrouter.ai → Sign in**
2. Click **avatar → API Keys → Create Key** → đặt tên `XPost`
3. Copy key dạng: `sk-or-v1-xxxxxxxxxxxxxxxxxxxxxxxx`

```json
"OpenRouter": {
  "ApiKey": "sk-or-v1-xxxxxxxxxxxxxxxxxxxxxxxx",
  "Model": "nvidia/nemotron-3-super-120b-a12b:free"
}
```

**Model miễn phí ổn định:**

| Model ID | Đặc điểm |
|----------|---------|
| `nvidia/nemotron-3-super-120b-a12b:free` | Chất lượng cao, khuyến nghị |
| `mistralai/mistral-7b-instruct:free` | Nhanh, nhẹ |
| `meta-llama/llama-3.1-8b-instruct:free` | Cân bằng |

---

## 8. Chạy Dự Án Lần Đầu

### Chạy Backend API

```powershell
cd src\XPost.WebAPI
dotnet run
# Đợi: "Now listening on: http://localhost:5243"
```

### Chạy Frontend

```powershell
cd src\XPost.Frontend
npm install        # Chỉ chạy lần đầu
npm run dev
# Đợi: "Local: http://localhost:5173/"
```

### Đăng ký tài khoản đầu tiên

Mở trình duyệt → **http://localhost:5173** → Đăng ký → Đăng nhập.

---

## 9. Kết Nối Google & Xem Dữ Liệu

### Bước 9.1 — Kết nối tài khoản Google

1. Vào **Marketing → Google Connect**
2. Click **Connect Google Account**
3. Chọn tài khoản Google → đồng ý cấp quyền
4. Hệ thống redirect về — tài khoản xuất hiện trong danh sách

**Nếu thấy lỗi "Access blocked":** Email chưa được thêm vào Test users (xem bước 5.3)

### Bước 9.2 — Đồng bộ và xem dữ liệu

1. Click **Sync Data** trên card tài khoản → hệ thống kéo danh sách GSC sites + GA4 properties
2. Click vào 1 site GSC → trang GSC Report mở ra
3. Click **Sync Metrics** → tải dữ liệu từ Google (lần đầu mất 1-2 phút)

**Các tab trong GSC Report:**
- **Overview:** Clicks, Impressions, CTR, Vị trí theo ngày
- **Keywords:** Top từ khoá mang traffic
- **Pages:** Top trang hiệu suất cao
- **Indexing:** Tỷ lệ trang được index

---

## 10. Lịch Báo Cáo Tự Động

### Tạo lịch mới

Vào **Marketing → Reports → Tạo lịch mới**:

| Trường | Mô tả | Ví dụ |
|--------|-------|-------|
| Tên báo cáo | Tên hiển thị | "Báo cáo SEO tuần" |
| Loại | GSC / GA4 / Kết hợp | Kết hợp |
| Tần suất | Hàng ngày/tuần/tháng | Hàng tuần |
| Giờ gửi | Giờ địa phương | 08:00 |
| Timezone | Múi giờ | Asia/Ho_Chi_Minh |
| Người nhận | Email, cách nhau bằng dấu phẩy | boss@company.com |

### Tần suất ảnh hưởng đến dữ liệu nào trong báo cáo

**Giờ gửi** và **kỳ dữ liệu** là hai thứ độc lập. Tần suất quyết định kỳ dữ liệu trong email:

| Tần suất | Kỳ dữ liệu trong báo cáo |
|----------|--------------------------|
| **Hàng ngày** | Hôm qua (1 ngày) |
| **Hàng tuần** | 7 ngày gần nhất tính đến hôm qua |
| **Hàng tháng** | Toàn bộ tháng dương lịch trước |

**Ví dụ:** Đặt WEEKLY + gửi lúc 15:00 hôm nay → 15h nhận email báo cáo 7 ngày. Tuần sau cùng ngày cùng giờ sẽ gửi lại tự động.

### Gửi hôm nay (tùy chọn khi tạo/chỉnh sửa)

Khi tạo hoặc chỉnh sửa lịch, có thể chọn:
- **Hôm nay lúc X giờ:** Worker sẽ gửi ngay trong ngày
- **Ngày mai lúc X giờ:** Gửi ngày mai (mặc định)

Khi chỉnh sửa lịch, hệ thống tự động phát hiện nếu lần gửi tiếp theo là hôm nay và tự chọn "Hôm nay".

---

## 11. Cài Worker Services Chạy Nền

Worker Services tự động: đồng bộ dữ liệu Google, gửi báo cáo, đánh giá cảnh báo.

### Chạy thủ công (development):

```powershell
cd src\XPost.WorkerServices
dotnet run
```

### Cài làm Windows Service (production):

```powershell
# Bước 1: Build (chạy từ thư mục gốc dự án)
dotnet publish src\XPost.WorkerServices -c Release -o C:\Services\XPostWorker

# Bước 2: Đăng ký service (chạy với quyền Administrator)
sc.exe create "XPostWorkerServices" binPath="C:\Services\XPostWorker\XPost.WorkerServices.exe" start=auto DisplayName="XPost Worker Services"

# Bước 3: Khởi động
sc.exe start "XPostWorkerServices"
```

### Cập nhật code Worker khi có thay đổi:

```powershell
# 1. Dừng service (cần quyền Administrator)
sc.exe stop "XPostWorkerServices"

# 2. Publish code mới
dotnet publish src\XPost.WorkerServices -c Release -o C:\Services\XPostWorker

# 3. Khởi động lại
sc.exe start "XPostWorkerServices"
```

### Các tác vụ Worker chạy tự động:

| Worker | Chu kỳ | Việc làm |
|--------|--------|---------|
| `TokenRefreshWorker` | Mỗi 1 giờ | Làm mới access_token Google trước khi hết hạn |
| `MarketingSyncWorker` | Mỗi 6 giờ | Đồng bộ dữ liệu GSC và GA4 vào SQL Server |
| `ReportSchedulerWorker` | Mỗi 5 phút | Kiểm tra lịch → gửi email báo cáo đến giờ |
| `AlertEvaluatorWorker` | Mỗi ngày | Kiểm tra ngưỡng cảnh báo → gửi email nếu vượt |

---

## 12. Xử Lý Lỗi Thường Gặp

---

### Lỗi: `redirect_uri_mismatch` khi đăng nhập Google

**Nguyên nhân:** URL callback trong code khác với URL đã đăng ký trên Google Cloud.

**Fix:**
1. Vào Google Cloud → **APIs & Services → Credentials** → click OAuth client
2. **Authorized redirect URIs:** đảm bảo có đúng `http://localhost:5173/marketing/google/callback`
3. Kiểm tra `appsettings.json → Google.RedirectUri` phải y chang
4. Lưu → đợi vài phút → thử lại

---

### Lỗi: "Access blocked" / "App chưa được xác minh"

**Nguyên nhân:** Email dùng để đăng nhập chưa được thêm vào Test users.

**Fix:**
1. Vào Google Cloud → **APIs & Services → OAuth consent screen → Test users**
2. Click **+ ADD USERS** → thêm email Google của bạn → **SAVE**

---

### Worker Service chạy nhưng không sync dữ liệu / không gửi email

**Nguyên nhân phổ biến nhất:** Worker chạy dưới `NT AUTHORITY\SYSTEM` không có quyền truy cập database.

**Kiểm tra trong Event Viewer:**
```powershell
Get-EventLog -LogName Application -Source "*XPost*" -Newest 20 | Select-Object TimeGenerated, EntryType, Message | Format-List
```

Nếu thấy lỗi `Login failed for user 'NT AUTHORITY\SYSTEM'` → thực hiện bước 2.5 (cấp quyền SQL Server).

---

### Dữ liệu có trong DB nhưng không hiển thị trên UI

**Nguyên nhân:** Một số bản ghi có `TenantId = NULL` → bị global query filter lọc ra.

**Fix — Mở PowerShell và chạy:**

```powershell
Add-Type -AssemblyName System.Data
$conn = New-Object System.Data.SqlClient.SqlConnection("Server=TEN_SERVER\INSTANCE;Database=XPost;Integrated Security=true;TrustServerCertificate=True")
$conn.Open()

# Fix TenantId NULL cho ReportSchedules và các bảng khác
$tables = @("ReportSchedules", "GoogleConnections", "GscSites", "Ga4Properties")
foreach ($table in $tables) {
    $cmd = $conn.CreateCommand()
    $cmd.CommandText = "UPDATE t SET t.TenantId = u.TenantId FROM $table t INNER JOIN AspNetUsers u ON t.UserId = u.Id WHERE t.TenantId IS NULL AND u.TenantId IS NOT NULL"
    $rows = $cmd.ExecuteNonQuery()
    Write-Host "Fixed $table: $rows rows"
}
$conn.Close()
```

**Nguyên nhân gốc:** Khi tạo dữ liệu, HTTP context chưa có claim TenantId (thường xảy ra trong quá trình dev sớm hoặc tạo qua script).

---

### Lỗi: `dotnet ef database update` thất bại

```powershell
# Cài EF tools nếu chưa có
dotnet tool install --global dotnet-ef

# Chạy với verbose để xem lỗi chi tiết
dotnet ef database update --verbose
```

- Lỗi `Cannot open database` → tên server trong connection string sai
- Lỗi `Login failed` → dùng SQL Auth thay vì Integrated Security

---

### Lỗi: Email không gửi được

1. **App Password đúng chưa?** — 16 ký tự tạo từ Google Account, không phải mật khẩu Gmail thường
2. **2FA đã bật chưa?** — Không có 2FA thì không tạo được App Password
3. **Worker Service đã có quyền DB chưa?** — Kiểm tra bước 2.5

---

### Lỗi: AI báo "429 Too Many Requests"

Đổi model trong `appsettings.json`:
```json
"OpenRouter": {
  "Model": "mistralai/mistral-7b-instruct:free"
}
```
Restart WebAPI sau khi đổi.

---

### Token Google hết hạn (badge "Token Expired")

1. **Marketing → Google Connect** → card hiện badge đỏ **"Token Expired"**
2. Click **Reconnect** → đăng nhập Google lại

> Phòng tránh: Đảm bảo Worker Service đang chạy — `TokenRefreshWorker` tự làm mới token mỗi giờ.

---

## Thông Tin File Quan Trọng

```
src/XPost.WebAPI/appsettings.json          ← Config chính (Google, Email, JWT, AI)
src/XPost.WorkerServices/appsettings.json  ← Config Worker (phải giống WebAPI)
src/XPost.Frontend/src/lib/axios.ts        ← URL backend của Frontend
src/XPost.WebAPI/Program.cs                ← Toàn bộ API routes
C:\Services\XPostWorker\                   ← Thư mục binary Worker Service (nếu cài Windows Service)
```

**Mỗi khi thay đổi appsettings.json:**
- Backend: Tự restart (`dotnet run` đọc lại)
- Worker Service: Cần `sc.exe stop` → `sc.exe start` lại

---

*Cập nhật lần cuối: 2026-05-08*
