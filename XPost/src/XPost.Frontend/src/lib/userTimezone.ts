/**
 * Múi giờ dùng cho GSC / GA4 / báo cáo:
 * 1) Sau đăng nhập (và khi vào app), gọi IP geolocation nhẹ → lưu IANA TZ (vd. America/Los_Angeles).
 * 2) Nếu không lấy được → dùng múi giờ trình duyệt (Intl), phản ánh OS của user.
 * Không ép mặc định Asia/Ho_Chi_Minh cho khoảng ngày API.
 */

const BROWSER_TZ_STORAGE = 'xpost_user_timezone';
const GEO_TZ_STORAGE = 'xpost_reporting_timezone_geo';
const GEO_TZ_RETRY_AFTER = 'xpost_geo_tz_retry_after';

/** CustomEvent name — GSC/GA4 có thể lắng nghe để cập nhật khi TZ theo IP về sau. */
export const REPORTING_TZ_UPDATED_EVENT = 'xpost-reporting-tz-updated';

export function isValidIanaTimeZone(tz: string): boolean {
  if (!tz || typeof tz !== 'string') return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function getCachedGeoTimezone(): string | null {
  try {
    const cached = typeof localStorage !== 'undefined' ? localStorage.getItem(GEO_TZ_STORAGE) : null;
    return cached && isValidIanaTimeZone(cached) ? cached : null;
  } catch {
    return null;
  }
}

/** TZ dùng cho báo cáo: ưu tiên geolocation IP (sau login), không có thì TZ trình duyệt. */
export function getReportingTimezone(): string {
  const geo = getCachedGeoTimezone();
  if (geo) return geo;
  return detectUserTimezone();
}

/** Trả về IANA TZ nếu parse OK, ngược lại null */
function parseGeoJson(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null;

  // ipwho.is — gốc domain (KHÔNG dùng /json — endpoint đó thường 404)
  const w = data as { success?: boolean; timezone?: { id?: string } };
  if (w.success === true && typeof w.timezone?.id === 'string') {
    return isValidIanaTimeZone(w.timezone.id) ? w.timezone.id : null;
  }

  // freeipapi.com — fallback
  const f = data as { timeZones?: unknown };
  if (Array.isArray(f.timeZones) && f.timeZones.length > 0) {
    const z = String(f.timeZones[0]);
    return isValidIanaTimeZone(z) ? z : null;
  }

  return null;
}

/**
 * Đồng bộ IANA TZ theo IP (geolocation nhẹ).
 * Thử ipwho.is (root URL) → freeipapi.com. Cache localStorage — không throw.
 */
export async function syncReportingTimezoneFromGeo(): Promise<string> {
  const cached = getCachedGeoTimezone();
  if (cached) return cached;

  // All providers failed recently — don't retry until the backoff expires (24 h)
  try {
    const retryAfter = typeof localStorage !== 'undefined' ? localStorage.getItem(GEO_TZ_RETRY_AFTER) : null;
    if (retryAfter && Date.now() < Number(retryAfter)) return getReportingTimezone();
  } catch { /* ignore */ }

  if (typeof fetch === 'undefined') return getReportingTimezone();
  const ac = new AbortController();
  const tid = typeof window !== 'undefined' ? window.setTimeout(() => ac.abort(), 8000) : 0;
  const opts: RequestInit = { credentials: 'omit', signal: ac.signal };

  const tryUrls = ['https://ipwho.is/', 'https://freeipapi.com/api/json/'];
  let succeeded = false;

  try {
    for (const url of tryUrls) {
      try {
        const res = await fetch(url, opts);
        if (!res.ok) continue;
        const data: unknown = await res.json();
        const id = parseGeoJson(data);
        if (id) {
          localStorage.setItem(GEO_TZ_STORAGE, id);
          succeeded = true;
          break;
        }
      } catch {
        /* next provider */
      }
    }
  } finally {
    if (tid) window.clearTimeout(tid);
  }

  // Record backoff so we don't hammer failing providers on every page load
  if (!succeeded) {
    try {
      localStorage.setItem(GEO_TZ_RETRY_AFTER, String(Date.now() + 24 * 60 * 60 * 1000));
    } catch { /* ignore */ }
  }

  return getReportingTimezone();
}

/** Lấy IANA timezone từ trình duyệt (Intl), cache vào localStorage. */
export function detectUserTimezone(): string {
  try {
    const cached = localStorage.getItem(BROWSER_TZ_STORAGE);
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (detected && cached !== detected) {
      localStorage.setItem(BROWSER_TZ_STORAGE, detected);
    }
    return detected || cached || 'UTC';
  } catch {
    return 'UTC';
  }
}

/** Format Date → YYYY-MM-DD theo calendar wall-clock trong một IANA timezone. */
export function formatDateAsYmdInTimeZone(d: Date, timeZone: string): string {
  const tz = isValidIanaTimeZone(timeZone) ? timeZone : getReportingTimezone();
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d);
  } catch {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
}

/** Format Date → YYYY-MM-DD theo giờ local của trình duyệt. */
export function formatLocalYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addCalendarDaysToYmd(ymd: string, deltaDays: number): string {
  const [y, m, day] = ymd.split('-').map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(day)) return ymd;
  const u = Date.UTC(y, m - 1, day + deltaDays);
  const x = new Date(u);
  return `${x.getUTCFullYear()}-${String(x.getUTCMonth() + 1).padStart(2, '0')}-${String(x.getUTCDate()).padStart(2, '0')}`;
}

/**
 * Ngày kết thúc an toàn cho GSC/GA4: \"hôm nay\" theo TZ báo cáo trừ 2 ngày dương lịch
 * (dữ liệu Google chậm 1–3 ngày).
 */
export function latestAnalyticsDateYmd(timeZone?: string): string {
  const tz = timeZone != null && isValidIanaTimeZone(timeZone) ? timeZone : getReportingTimezone();
  const todayYmd = formatDateAsYmdInTimeZone(new Date(), tz);
  return addCalendarDaysToYmd(todayYmd, -2);
}

/**
 * Tính [from, to] theo múi giờ báo cáo (timezone IANA hoặc mặc định getReportingTimezone()).
 * - end = hôm nay (TZ) − 2 ngày
 * - start = end − (days − 1)
 */
export function getLocalDateBounds(
  dateRange: string,
  customFrom?: string,
  customTo?: string,
  timeZone?: string,
): { from: string; to: string } {
  if (dateRange === 'custom' && customFrom && customTo) {
    return { from: customFrom, to: customTo };
  }

  const tz =
    timeZone != null && isValidIanaTimeZone(timeZone) ? timeZone : getReportingTimezone();

  const todayYmd = formatDateAsYmdInTimeZone(new Date(), tz);
  const end = addCalendarDaysToYmd(todayYmd, -2);

  const days = parseInt(dateRange, 10);
  const n = Number.isFinite(days) && days > 0 ? days : 30;

  const start = addCalendarDaysToYmd(end, -(n - 1));
  return { from: start, to: end };
}

/** Nhãn UTC offset dễ đọc, ví dụ "+7", "-5", "+5:30". */
export function getUtcOffsetLabel(tz: string): string {
  try {
    const now = new Date();
    const utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
    const localMs = new Date(now.toLocaleString('en-US', { timeZone: tz })).getTime();
    const totalMins = Math.round((localMs - utcMs) / 60000);
    const sign = totalMins >= 0 ? '+' : '-';
    const abs = Math.abs(totalMins);
    const h = Math.floor(abs / 60);
    const m = abs % 60;
    return m === 0 ? `${sign}${h}` : `${sign}${h}:${String(m).padStart(2, '0')}`;
  } catch {
    return '';
  }
}
