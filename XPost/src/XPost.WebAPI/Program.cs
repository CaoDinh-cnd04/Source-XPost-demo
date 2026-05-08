using System.Security.Claims;
using System.Text;
using Hangfire;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using XPost.Application.DTOs.Marketing;
using XPost.Infrastructure.Jobs;
using XPost.Infrastructure.Persistence;
using XPost.Infrastructure.Services;
using XPost.Application;
using XPost.Application.Categories.Commands.SyncCategories;
using XPost.Application.Categories.Queries.GetCategories;
using XPost.Application.DTOs;
using XPost.Application.Interfaces;
using XPost.Application.Keywords.Commands.CreateKeyword;
using XPost.Application.Keywords.Commands.DeleteKeyword;
using XPost.Application.Keywords.Commands.GenerateContent;
using XPost.Application.Keywords.Commands.ImportKeywords;
using XPost.Application.Keywords.Commands.UpdateKeyword;
using XPost.Application.Keywords.Queries.GetKeywords;
using XPost.Application.Posts.Commands.CreatePost;
using XPost.Application.Posts.Commands.DeletePost;
using XPost.Application.Posts.Commands.PublishPost;
using XPost.Application.Posts.Commands.UpdatePost;
using XPost.Application.Posts.Queries.GetPostById;
using XPost.Application.Posts.Queries.GetPostStats;
using XPost.Application.Posts.Queries.GetPosts;
using XPost.Application.SocialAccounts.Queries.GetActiveSocialAccounts;
using XPost.Application.Tenants.Commands.CreateTenant;
using XPost.Application.Tenants.Commands.DeleteTenant;
using XPost.Application.Tenants.Commands.ToggleTenantStatus;
using XPost.Application.Tenants.Commands.UpdateSystemTenant;
using XPost.Application.Tenants.Commands.UpdateTenantProfile;
using XPost.Application.Tenants.Queries.GetTenantProfile;
using XPost.Application.Tenants.Queries.GetTenants;
using XPost.Application.Users.Commands.ChangePassword;
using XPost.Application.Users.Commands.CreateUser;
using XPost.Application.Users.Commands.ResetUserPassword;
using XPost.Application.Users.Commands.ToggleUserStatus;
using XPost.Application.Users.Commands.UpdateProfile;
using XPost.Application.Users.Commands.UpdateUser;
using XPost.Application.Users.Queries.GetProfile;
using XPost.Application.Users.Queries.GetUsers;
using XPost.Domain.Entities;
using XPost.Domain.Interfaces;
using XPost.Infrastructure;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddApplicationServices();
builder.Services.AddInfrastructureServices(builder.Configuration);

builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

builder.Services.AddAuthorization();

builder.Services.AddCors(options =>
{
    options.AddPolicy("AllowFrontend", policy =>
    {
        policy.WithOrigins(
                "http://localhost:5173",
                "http://localhost:3000",
                "https://post-app.mangxuyenviet.vn")
            .AllowAnyHeader()
            .AllowAnyMethod()
            .AllowCredentials();
    });
});

var app = builder.Build();

app.UseCors("AllowFrontend");

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

app.UseAuthentication();
app.UseAuthorization();

// Hangfire dashboard (accessible at /hangfire)
app.UseHangfireDashboard("/hangfire");

// Register recurring marketing jobs
RecurringJob.AddOrUpdate<MarketingJobService>("gsc-daily-sync",
    j => j.SyncAllGscMetricsAsync(), "0 6 * * *");
RecurringJob.AddOrUpdate<MarketingJobService>("ga4-daily-sync",
    j => j.SyncAllGa4MetricsAsync(), "0 6 * * *");
RecurringJob.AddOrUpdate<MarketingJobService>("google-token-refresh",
    j => j.RefreshExpiredTokensAsync(), "0 * * * *");
RecurringJob.AddOrUpdate<MarketingJobService>("send-scheduled-reports",
    j => j.SendScheduledReportsAsync(), "0 8 * * *");
RecurringJob.AddOrUpdate<MarketingJobService>("evaluate-alerts",
    j => j.EvaluateAlertsAsync(), "0 7 * * *");
RecurringJob.AddOrUpdate<MarketingJobService>("gsc-index-snapshots",
    j => j.RefreshAllGscIndexSnapshotsAsync(), "15 5 * * *");

// ─── AUTH ────────────────────────────────────────────────────────────────────

var auth = app.MapGroup("/api/auth");

auth.MapPost("/login", async (LoginDto dto, IAuthService authService) =>
{
    var (succeeded, token, error) = await authService.LoginAsync(dto.Email, dto.Password);
    return succeeded ? Results.Ok(new { token }) : Results.BadRequest(new { message = error });
});

auth.MapPost("/register", async (RegisterDto dto, IAuthService authService) =>
{
    var (succeeded, error) = await authService.RegisterAsync(dto.Email, dto.Password, dto.FullName, dto.FirstName, dto.LastName);
    return succeeded ? Results.Ok() : Results.BadRequest(new { message = error });
});

// ─── PROFILE ─────────────────────────────────────────────────────────────────

var profile = app.MapGroup("/api/profile").RequireAuthorization();

profile.MapGet("/", async (IMediator mediator) =>
{
    var result = await mediator.Send(new GetProfileQuery());
    return result != null ? Results.Ok(result) : Results.NotFound();
});

profile.MapPut("/", async (UpdateProfileCommand command, IMediator mediator) =>
{
    var (succeeded, error) = await mediator.Send(command);
    return succeeded ? Results.Ok() : Results.BadRequest(new { message = error });
});

profile.MapPost("/avatar", async (IFormFile file, ClaimsPrincipal user, IFileService fileService, IAuthService authService) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    if (userId == null) return Results.Unauthorized();
    if (file == null || file.Length == 0) return Results.BadRequest(new { message = "No file provided" });
    await using var stream = file.OpenReadStream();
    var url = await fileService.SaveFileAsync(stream, file.FileName, "avatars");
    await authService.UpdateProfileAsync(userId, null!, null!, null!, null!, null!, url);
    return Results.Ok(new { url });
}).DisableAntiforgery();

profile.MapPost("/change-password", async (ChangePasswordCommand command, IMediator mediator) =>
{
    var (succeeded, error) = await mediator.Send(command);
    return succeeded ? Results.Ok() : Results.BadRequest(new { message = error });
});

// ─── POSTS ────────────────────────────────────────────────────────────────────

var posts = app.MapGroup("/api/posts").RequireAuthorization();

posts.MapGet("/", async (
    ClaimsPrincipal user,
    IMediator mediator,
    string? keyword = null,
    string? categoryId = null,
    int? status = null,
    int pageIndex = 1,
    int pageSize = 10) =>
{
    Guid? categoryGuid = null;
    if (!string.IsNullOrWhiteSpace(categoryId) && Guid.TryParse(categoryId, out var cid))
        categoryGuid = cid;

    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var result = await mediator.Send(new GetPostsQuery
    {
        UserId = userId,
        Keyword = string.IsNullOrWhiteSpace(keyword) ? null : keyword,
        CategoryId = categoryGuid,
        Status = status,
        PageIndex = pageIndex > 0 ? pageIndex : 1,
        PageSize = pageSize > 0 ? pageSize : 10
    });
    return Results.Ok(result);
}).WithName("GetPosts");

posts.MapGet("/stats", async (ClaimsPrincipal user, IMediator mediator) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub") ?? string.Empty;
    var result = await mediator.Send(new GetPostStatsQuery { UserId = userId });
    return Results.Ok(result);
});

posts.MapGet("/{id:guid}", async (Guid id, IMediator mediator) =>
{
    var result = await mediator.Send(new GetPostByIdQuery { Id = id });
    return result != null ? Results.Ok(result) : Results.NotFound();
});

posts.MapPost("/", async (CreatePostDto dto, ClaimsPrincipal user, IMediator mediator) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    if (userId == null) return Results.Unauthorized();
    var result = await mediator.Send(new CreatePostCommand { UserId = userId, Dto = dto });
    return Results.Created($"/api/posts/{result.Id}", result);
});

posts.MapPut("/{id:guid}", async (Guid id, UpdatePostDto dto, ClaimsPrincipal user, IMediator mediator) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    if (userId == null) return Results.Unauthorized();
    dto.Id = id;
    var result = await mediator.Send(new UpdatePostCommand { UserId = userId, Dto = dto });
    return result != null ? Results.Ok(result) : Results.NotFound();
});

posts.MapDelete("/{id:guid}", async (Guid id, ClaimsPrincipal user, IMediator mediator) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    if (userId == null) return Results.Unauthorized();
    await mediator.Send(new DeletePostCommand { Id = id, UserId = userId });
    return Results.NoContent();
});

posts.MapPost("/{id:guid}/publish", async (Guid id, IMediator mediator) =>
{
    var result = await mediator.Send(new PublishPostCommand { PostId = id });
    return Results.Ok(result);
});

// ─── CATEGORIES ───────────────────────────────────────────────────────────────

var categories = app.MapGroup("/api/categories").RequireAuthorization();

categories.MapGet("/", async (IMediator mediator) =>
{
    var result = await mediator.Send(new GetCategoriesQuery());
    return Results.Ok(result);
});

categories.MapPost("/sync", async (SyncCategoriesCommand command, IMediator mediator) =>
{
    await mediator.Send(command);
    return Results.Ok();
});

// ─── SOCIAL ACCOUNTS ─────────────────────────────────────────────────────────

var socialAccounts = app.MapGroup("/api/social-accounts").RequireAuthorization();

socialAccounts.MapGet("/", async (ClaimsPrincipal user, IMediator mediator) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    if (userId == null) return Results.Unauthorized();
    var result = await mediator.Send(new GetActiveSocialAccountsQuery { UserId = userId });
    return Results.Ok(result);
});

socialAccounts.MapPost("/", async (CreateSocialAccountDto dto, ClaimsPrincipal user, IUnitOfWork unitOfWork) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    if (userId == null) return Results.Unauthorized();
    var account = new SocialAccount
    {
        UserId = userId,
        Platform = dto.Platform,
        AccountName = dto.AccountName,
        AccountIdentifier = dto.AccountIdentifier,
        ApiBaseUrl = dto.ApiBaseUrl,
        ApiPostEndpoint = dto.ApiPostEndpoint,
        ApiMethod = dto.ApiMethod,
        AuthType = dto.AuthType,
        ApiKey = dto.ApiKey,
        ApiSecret = dto.ApiSecret,
        AccessToken = dto.AccessToken,
        RefreshToken = dto.RefreshToken,
        TokenExpiredAtUtc = dto.TokenExpiredAtUtc,
        CustomHeadersJson = dto.CustomHeadersJson,
        FieldMappingJson = dto.FieldMappingJson,
        IsActive = dto.IsActive,
        CreatedAt = DateTime.UtcNow
    };
    await unitOfWork.Repository<SocialAccount>().AddAsync(account);
    await unitOfWork.CompleteAsync();
    return Results.Created($"/api/social-accounts/{account.Id}", new { account.Id });
});

socialAccounts.MapPut("/{id:guid}", async (Guid id, UpdateSocialAccountDto dto, ClaimsPrincipal user, IUnitOfWork unitOfWork) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var repo = unitOfWork.Repository<SocialAccount>();
    var accounts = await repo.GetAsync(a => a.Id == id && a.UserId == userId);
    var account = accounts.FirstOrDefault();
    if (account == null) return Results.NotFound();
    account.AccountName = dto.AccountName;
    account.AccountIdentifier = dto.AccountIdentifier;
    account.ApiBaseUrl = dto.ApiBaseUrl;
    account.ApiPostEndpoint = dto.ApiPostEndpoint;
    account.ApiMethod = dto.ApiMethod;
    account.AuthType = dto.AuthType;
    account.ApiKey = dto.ApiKey;
    account.ApiSecret = dto.ApiSecret;
    account.AccessToken = dto.AccessToken;
    account.RefreshToken = dto.RefreshToken;
    account.TokenExpiredAtUtc = dto.TokenExpiredAtUtc;
    account.CustomHeadersJson = dto.CustomHeadersJson;
    account.FieldMappingJson = dto.FieldMappingJson;
    account.IsActive = dto.IsActive;
    account.UpdatedAt = DateTime.UtcNow;
    await repo.UpdateAsync(account);
    await unitOfWork.CompleteAsync();
    return Results.Ok();
});

socialAccounts.MapDelete("/{id:guid}", async (Guid id, ClaimsPrincipal user, IUnitOfWork unitOfWork) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var repo = unitOfWork.Repository<SocialAccount>();
    var accounts = await repo.GetAsync(a => a.Id == id && a.UserId == userId);
    var account = accounts.FirstOrDefault();
    if (account == null) return Results.NotFound();
    await repo.DeleteAsync(account);
    await unitOfWork.CompleteAsync();
    return Results.NoContent();
});

// ─── KEYWORDS ────────────────────────────────────────────────────────────────

var keywords = app.MapGroup("/api/keywords").RequireAuthorization();

keywords.MapGet("/", async (IMediator mediator) =>
{
    var result = await mediator.Send(new GetKeywordsQuery());
    return Results.Ok(result);
});

keywords.MapPost("/", async (CreateKeywordCommand command, IMediator mediator) =>
{
    var id = await mediator.Send(command);
    return Results.Created($"/api/keywords/{id}", new { id });
});

keywords.MapPut("/{id:guid}", async (Guid id, UpdateKeywordCommand command, IMediator mediator) =>
{
    command.Id = id;
    await mediator.Send(command);
    return Results.Ok();
});

keywords.MapDelete("/{id:guid}", async (Guid id, IMediator mediator) =>
{
    await mediator.Send(new DeleteKeywordCommand { Id = id });
    return Results.NoContent();
});

keywords.MapPost("/import", async (ImportKeywordsCommand command, IMediator mediator) =>
{
    var count = await mediator.Send(command);
    return Results.Ok(new { imported = count });
});

keywords.MapPost("/{id:guid}/generate", async (Guid id, IMediator mediator) =>
{
    await mediator.Send(new GenerateContentFromKeywordCommand { KeywordId = id });
    return Results.Ok();
});

// ─── USERS ───────────────────────────────────────────────────────────────────

var users = app.MapGroup("/api/users").RequireAuthorization();

users.MapGet("/", async (IMediator mediator) =>
{
    var result = await mediator.Send(new GetUsersQuery());
    return Results.Ok(result);
});

users.MapPost("/", async (CreateUserCommand command, IMediator mediator) =>
{
    var (succeeded, error) = await mediator.Send(command);
    return succeeded ? Results.Ok() : Results.BadRequest(new { message = error });
});

users.MapPut("/{id}", async (string id, UpdateUserCommand command, IMediator mediator) =>
{
    command.UserId = id;
    var (succeeded, error) = await mediator.Send(command);
    return succeeded ? Results.Ok() : Results.BadRequest(new { message = error });
});

users.MapPost("/{id}/toggle-status", async (string id, IMediator mediator) =>
{
    var (succeeded, error) = await mediator.Send(new ToggleUserStatusCommand { UserId = id });
    return succeeded ? Results.Ok() : Results.BadRequest(new { message = error });
});

users.MapPost("/{id}/reset-password", async (string id, ResetUserPasswordCommand command, IMediator mediator) =>
{
    command.UserId = id;
    var (succeeded, error) = await mediator.Send(command);
    return succeeded ? Results.Ok() : Results.BadRequest(new { message = error });
});

// ─── TENANTS ─────────────────────────────────────────────────────────────────

var tenants = app.MapGroup("/api/tenants").RequireAuthorization();

tenants.MapGet("/profile", async (IMediator mediator) =>
{
    var result = await mediator.Send(new GetTenantProfileQuery());
    return result != null ? Results.Ok(result) : Results.NotFound();
});

tenants.MapPut("/profile", async (UpdateTenantProfileCommand command, IMediator mediator) =>
{
    var (succeeded, error) = await mediator.Send(command);
    return succeeded ? Results.Ok() : Results.BadRequest(new { message = error });
});

var adminTenants = app.MapGroup("/api/admin/tenants").RequireAuthorization();

adminTenants.MapGet("/", async (IMediator mediator) =>
{
    var result = await mediator.Send(new GetTenantsQuery());
    return Results.Ok(result);
});

adminTenants.MapPost("/", async (CreateTenantCommand command, IMediator mediator) =>
{
    var (succeeded, tenantId, error) = await mediator.Send(command);
    return succeeded ? Results.Ok(new { tenantId }) : Results.BadRequest(new { message = error });
});

adminTenants.MapPut("/{id:guid}", async (Guid id, UpdateSystemTenantCommand command, IMediator mediator) =>
{
    command.TenantId = id;
    await mediator.Send(command);
    return Results.Ok();
});

adminTenants.MapDelete("/{id:guid}", async (Guid id, IMediator mediator) =>
{
    await mediator.Send(new DeleteTenantCommand { TenantId = id });
    return Results.NoContent();
});

adminTenants.MapPost("/{id:guid}/toggle-status", async (Guid id, IMediator mediator) =>
{
    await mediator.Send(new ToggleTenantStatusCommand { TenantId = id });
    return Results.Ok();
});

// ─── FILE UPLOAD ─────────────────────────────────────────────────────────────

app.MapPost("/api/upload", [Authorize] async (IFormFile file, IFileService fileService) =>
{
    if (file == null || file.Length == 0) return Results.BadRequest(new { message = "No file" });
    await using var stream = file.OpenReadStream();
    var url = await fileService.SaveFileAsync(stream, file.FileName, "uploads");
    return Results.Ok(new { url });
}).DisableAntiforgery();

// ─── MARKETING ───────────────────────────────────────────────────────────────

var marketing = app.MapGroup("/api/marketing").RequireAuthorization();

// Google OAuth ────────────────────────────────────────────────────────────────

marketing.MapGet("/google/auth-url", (IGoogleAuthService authService, ClaimsPrincipal user) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub") ?? "";
    var state = Convert.ToBase64String(System.Text.Encoding.UTF8.GetBytes(userId));
    return Results.Ok(new { url = authService.GetAuthorizationUrl(state) });
});

marketing.MapGet("/google/connections", async (ApplicationDbContext db) =>
{
    var connections = await db.GoogleConnections
        .Include(c => c.GscSites)
        .Include(c => c.Ga4Properties)
        .ToListAsync();

    return Results.Ok(connections.Select(c => new GoogleConnectionDto
    {
        Id = c.Id, GoogleEmail = c.GoogleEmail, IsActive = c.IsActive,
        TokenExpiresAtUtc = c.TokenExpiresAtUtc,
        GscSiteCount = c.GscSites.Count, Ga4PropertyCount = c.Ga4Properties.Count,
        CreatedAt = c.CreatedAt
    }));
});

marketing.MapPost("/google/callback", async (ConnectGoogleRequest request, ClaimsPrincipal user,
    IGoogleAuthService authService, ApplicationDbContext db, IGscService gscService, IGa4Service ga4Service,
    ILogger<Program> logger) =>
{
    var result = await authService.ExchangeCodeAsync(request.Code);
    if (!result.Success) return Results.BadRequest(new { message = result.Error });

    var userInfo = await authService.GetUserInfoAsync(result.AccessToken);
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub")!;

    // Tenant for marketing rows must match JWT tenant filter, or GSC/GA4 lists stay empty for tenant users.
    var tenantIdForConn = await db.Users.IgnoreQueryFilters().AsNoTracking()
        .Where(u => u.Id == userId)
        .Select(u => u.TenantId)
        .FirstOrDefaultAsync();

    var existing = await db.GoogleConnections.IgnoreQueryFilters()
        .FirstOrDefaultAsync(c => c.UserId == userId && c.GoogleEmail == userInfo.Email);

    GoogleConnection connectionRow;
    if (existing != null)
    {
        existing.AccessToken = result.AccessToken;
        if (result.RefreshToken != null) existing.RefreshToken = result.RefreshToken;
        existing.TokenExpiresAtUtc = result.ExpiresAtUtc;
        existing.IsActive = true;
        existing.TenantId = tenantIdForConn;
        existing.UpdatedAt = DateTime.UtcNow;
        connectionRow = existing;
    }
    else
    {
        connectionRow = new GoogleConnection
        {
            UserId = userId,
            GoogleEmail = userInfo.Email,
            GoogleAccountId = userInfo.Id,
            AccessToken = result.AccessToken,
            RefreshToken = result.RefreshToken,
            TokenExpiresAtUtc = result.ExpiresAtUtc,
            TenantId = tenantIdForConn
        };
        db.GoogleConnections.Add(connectionRow);
    }

    await db.SaveChangesAsync();
    await AuditHelper.LogAsync(db, user, "google.connect", "GoogleConnection", connectionRow.Id.ToString(), userInfo.Email, httpContext: null);

    try
    {
        await gscService.SyncSitesAsync(connectionRow.Id);
        await ga4Service.SyncPropertiesAsync(connectionRow.Id);
    }
    catch (Exception ex)
    {
        logger.LogWarning(ex, "Auto sync GSC/GA4 after Google connect failed for connection {ConnectionId}", connectionRow.Id);
    }

    return Results.Ok(new { message = "Google account connected successfully" });
});

marketing.MapDelete("/google/{id:guid}", async (Guid id, ClaimsPrincipal user, ApplicationDbContext db, IGoogleAuthService authService, ILogger<Program> logger) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var conn = await db.GoogleConnections.IgnoreQueryFilters()
        .FirstOrDefaultAsync(c => c.Id == id && c.UserId == userId);
    if (conn == null) return Results.NotFound();

    // Thu hồi refresh token tại Google trước khi xóa
    if (!string.IsNullOrEmpty(conn.RefreshToken))
    {
        var revoked = await authService.RevokeTokenAsync(conn.RefreshToken);
        if (!revoked) logger.LogWarning("Google token revocation failed for connection {Id}, proceeding with local delete", id);
    }

    // Xóa token khỏi DB trước khi remove entity (audit trail)
    conn.AccessToken = string.Empty;
    conn.RefreshToken = null;
    conn.IsActive = false;
    await db.SaveChangesAsync();

    db.GoogleConnections.Remove(conn);
    await db.SaveChangesAsync();
    await AuditHelper.LogAsync(db, user, "google.disconnect", "GoogleConnection", id.ToString(), conn.GoogleEmail);
    return Results.NoContent();
});

// GSC ─────────────────────────────────────────────────────────────────────────

marketing.MapGet("/gsc/sites", async (ApplicationDbContext db) =>
{
    var sites = await db.GscSites.OrderBy(s => s.SiteUrl).ToListAsync();
    return Results.Ok(sites.Select(s => new GscSiteDto
    {
        Id = s.Id, GoogleConnectionId = s.GoogleConnectionId, SiteUrl = s.SiteUrl,
        SiteType = s.SiteType, PermissionLevel = s.PermissionLevel,
        IsActive = s.IsActive, LastSyncedAtUtc = s.LastSyncedAtUtc
    }));
});

marketing.MapPost("/gsc/sync-sites/{connectionId:guid}", async (Guid connectionId, IGscService gscService) =>
{
    await gscService.SyncSitesAsync(connectionId);
    return Results.Ok();
});

marketing.MapPost("/gsc/sync-metrics/{siteId:guid}", async (Guid siteId, IGscService gscService) =>
{
    var end = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(-1));
    await gscService.SyncMetricsAsync(siteId, end.AddDays(-90), end);
    return Results.Ok();
});

marketing.MapGet("/gsc/summary/{siteId:guid}", async (Guid siteId, string? from, string? to, string? searchType, ApplicationDbContext db, IGscService gscService, bool? rolling24h) =>
{
    static string NormGscSearchType(string? raw)
    {
        var t = (raw ?? "web").Trim().ToLowerInvariant();
        return t is "web" or "image" or "video" or "news" ? t : "web";
    }

    var gscType = NormGscSearchType(searchType);

    if (rolling24h == true)
    {
        var live = await gscService.TryGetRolling24HourSummaryAsync(siteId, gscType);
        if (live != null)
            return Results.Ok(live);
    }

    var end = to != null ? DateOnly.Parse(to) : DateOnly.FromDateTime(DateTime.UtcNow.AddDays(-1));
    var start = from != null ? DateOnly.Parse(from) : end.AddDays(-30);

    // GscMetrics sync is web-only; other search types must come from the API.
    if (gscType != "web")
    {
        var typed = await gscService.TryGetSummaryFromApiAsync(siteId, start, end, gscType);
        return Results.Ok(typed ?? new GscSummaryDto());
    }

    var hasDbData = await db.GscMetrics.AsNoTracking()
        .AnyAsync(m => m.GscSiteId == siteId && m.Date >= start && m.Date <= end);
    if (!hasDbData)
    {
        var liveRange = await gscService.TryGetSummaryFromApiAsync(siteId, start, end);
        if (liveRange != null)
            return Results.Ok(liveRange);
    }

    var inclusiveDays = Math.Max(1, end.DayNumber - start.DayNumber + 1);
    var prevEnd = start.AddDays(-1);
    var prevStart = prevEnd.AddDays(-(inclusiveDays - 1));

    var daily = await db.GscMetrics
        .Where(m => m.GscSiteId == siteId && m.Date >= start && m.Date <= end && m.Query == null && m.Page == null)
        .GroupBy(m => m.Date)
        .Select(g => new GscDailyDto { Date = g.Key, Clicks = g.Sum(m => m.Clicks), Impressions = g.Sum(m => m.Impressions), Ctr = g.Average(m => m.Ctr), Position = g.Average(m => m.Position) })
        .OrderBy(g => g.Date).ToListAsync();

    var topQueries = await db.GscMetrics
        .Where(m => m.GscSiteId == siteId && m.Date >= start && m.Date <= end && m.Query != null)
        .GroupBy(m => m.Query)
        .Select(g => new GscMetricDto { Query = g.Key, Clicks = g.Sum(m => m.Clicks), Impressions = g.Sum(m => m.Impressions), Ctr = g.Average(m => m.Ctr), Position = g.Average(m => m.Position) })
        .OrderByDescending(g => g.Clicks).Take(20).ToListAsync();

    // Page-level: sync stores date+query+page rows (Query và Page cùng lúc). Gom theo Page, không yêu cầu Query null.
    var topPages = await db.GscMetrics
        .Where(m => m.GscSiteId == siteId && m.Date >= start && m.Date <= end && m.Page != null)
        .GroupBy(m => m.Page)
        .Select(g => new GscMetricDto
        {
            Page = g.Key,
            Clicks = g.Sum(m => m.Clicks),
            Impressions = g.Sum(m => m.Impressions),
            Ctr = g.Sum(m => m.Impressions) > 0 ? (double)g.Sum(m => m.Clicks) / g.Sum(m => m.Impressions) : 0,
            Position = g.Sum(m => m.Impressions) > 0 ? g.Sum(m => m.Position * m.Impressions) / g.Sum(m => m.Impressions) : 0
        })
        .OrderByDescending(g => g.Clicks).Take(20).ToListAsync();

    var prevClicks = await db.GscMetrics
        .Where(m => m.GscSiteId == siteId && m.Date >= prevStart && m.Date <= prevEnd && m.Query == null && m.Page == null)
        .SumAsync(m => m.Clicks);
    var currClicks = daily.Sum(d => d.Clicks);
    var changePct = prevClicks > 0 ? ((double)(currClicks - prevClicks) / prevClicks) * 100 : 0;

    var totalImpr = daily.Sum(d => d.Impressions);
    var siteCtrBenchmark = totalImpr > 0 ? (double)currClicks / totalImpr : 0;
    var minImprForOpp = Math.Max(120L, (long)(totalImpr * 0.0015));
    var ctrThreshold = siteCtrBenchmark >= 0.00005
        ? Math.Min(0.045, siteCtrBenchmark * 0.55)
        : 0.012;

    var currQueryAgg = await db.GscMetrics
        .Where(m => m.GscSiteId == siteId && m.Date >= start && m.Date <= end && m.Query != null)
        .GroupBy(m => m.Query)
        .Select(g => new
        {
            Query = g.Key,
            AvgPos = g.Average(m => m.Position),
            Clicks = g.Sum(m => m.Clicks),
            Impr = g.Sum(m => m.Impressions),
            Ctr = g.Average(m => m.Ctr)
        })
        .ToListAsync();

    var prevQueryAgg = await db.GscMetrics
        .Where(m => m.GscSiteId == siteId && m.Date >= prevStart && m.Date <= prevEnd && m.Query != null)
        .GroupBy(m => m.Query)
        .Select(g => new { Query = g.Key, AvgPos = g.Average(m => m.Position), Impr = g.Sum(m => m.Impressions) })
        .ToListAsync();

    var prevMap = prevQueryAgg.Where(x => x.Query != null).ToDictionary(x => x.Query!, x => x);

    var queriesDeclining = new List<GscQueryRankChangeDto>();
    foreach (var c in currQueryAgg.Where(x => x.Query != null && x.Impr >= 50))
    {
        if (!prevMap.TryGetValue(c.Query!, out var p)) continue;
        if (p.Impr < 40) continue;
        var worsened = c.AvgPos - p.AvgPos;
        if (worsened < 0.8) continue;
        queriesDeclining.Add(new GscQueryRankChangeDto
        {
            Query = c.Query!,
            PreviousAvgPosition = Math.Round(p.AvgPos, 1),
            CurrentAvgPosition = Math.Round(c.AvgPos, 1),
            PositionWorsenedBy = Math.Round(worsened, 1),
            CurrentClicks = c.Clicks,
            CurrentImpressions = c.Impr
        });
    }
    queriesDeclining = queriesDeclining
        .OrderByDescending(q => q.PositionWorsenedBy * Math.Log10(q.CurrentImpressions + 10))
        .Take(25)
        .ToList();

    var lowCtrQueries = currQueryAgg
        .Where(x => x.Query != null && x.Impr >= minImprForOpp && x.Ctr <= ctrThreshold && x.Impr >= 80)
        .OrderByDescending(x => x.Impr)
        .Take(25)
        .Select(x => new GscCtrOpportunityDto
        {
            Query = x.Query,
            Page = null,
            Impressions = x.Impr,
            Clicks = x.Clicks,
            Ctr = x.Ctr,
            AvgPosition = Math.Round(x.AvgPos, 1),
            SiteCtrBenchmark = Math.Round(siteCtrBenchmark, 4)
        })
        .ToList();

    var pageAgg = await db.GscMetrics
        .Where(m => m.GscSiteId == siteId && m.Date >= start && m.Date <= end && m.Page != null)
        .GroupBy(m => m.Page)
        .Select(g => new
        {
            Page = g.Key,
            AvgPos = g.Sum(m => m.Impressions) > 0 ? g.Sum(m => m.Position * m.Impressions) / g.Sum(m => m.Impressions) : 0,
            Clicks = g.Sum(m => m.Clicks),
            Impr = g.Sum(m => m.Impressions),
            Ctr = g.Sum(m => m.Impressions) > 0 ? (double)g.Sum(m => m.Clicks) / g.Sum(m => m.Impressions) : 0
        })
        .ToListAsync();

    var lowCtrPages = pageAgg
        .Where(x => x.Page != null && x.Impr >= minImprForOpp && x.Ctr <= ctrThreshold && x.Impr >= 80)
        .OrderByDescending(x => x.Impr)
        .Take(25)
        .Select(x => new GscCtrOpportunityDto
        {
            Query = null,
            Page = x.Page,
            Impressions = x.Impr,
            Clicks = x.Clicks,
            Ctr = x.Ctr,
            AvgPosition = Math.Round(x.AvgPos, 1),
            SiteCtrBenchmark = Math.Round(siteCtrBenchmark, 4)
        })
        .ToList();

    var lowCtrPageSet = new HashSet<string>(lowCtrPages.Select(p => p.Page!).Where(s => !string.IsNullOrEmpty(s)), StringComparer.Ordinal);
    var seoInsights = new List<GscSeoInsightDto>();
    var pr = 1;
    foreach (var d in queriesDeclining.Take(12))
    {
        seoInsights.Add(new GscSeoInsightDto
        {
            Code = "RANK_DECLINE",
            Title = "Query losing average position",
            Detail = $"“{d.Query}” moved from avg position {d.PreviousAvgPosition:F1} to {d.CurrentAvgPosition:F1} (Δ +{d.PositionWorsenedBy:F1}). Re-check content, intent match, internal links, and snippet.",
            Query = d.Query,
            Page = null,
            Priority = pr++
        });
    }
    foreach (var q in lowCtrQueries.Take(10))
    {
        seoInsights.Add(new GscSeoInsightDto
        {
            Code = "LOW_CTR_QUERY",
            Title = "High impressions, weak CTR (query)",
            Detail = $"“{q.Query}”: {q.Impressions:N0} impressions, CTR {q.Ctr:P2} vs site {siteCtrBenchmark:P2}. Improve title & meta description for this search intent.",
            Query = q.Query,
            Page = null,
            Priority = pr++
        });
    }
    foreach (var pg in lowCtrPages.Take(10))
    {
        seoInsights.Add(new GscSeoInsightDto
        {
            Code = "LOW_CTR_PAGE",
            Title = "URL visible in SERP but CTR below benchmark",
            Detail = $"{pg.Page}: {pg.Impressions:N0} impressions at CTR {pg.Ctr:P2}. Test titles, structured data, and H1 alignment with top queries.",
            Page = pg.Page,
            Priority = pr++
        });
    }
    foreach (var x in pageAgg.Where(x => x.Page != null && x.Impr >= minImprForOpp && x.AvgPos >= 18
                                          && !lowCtrPageSet.Contains(x.Page!))
        .OrderByDescending(x => x.Impr).Take(8))
    {
        seoInsights.Add(new GscSeoInsightDto
        {
            Code = "DEEP_RANK_HIGH_IMPR",
            Title = "Ranks deep but still gets impressions",
            Detail = $"{x.Page} averages position {x.AvgPos:F1} with {x.Impr:N0} impressions. Strengthen on-page depth, FAQs, and supporting content.",
            Page = x.Page,
            Priority = pr++
        });
    }

    return Results.Ok(new GscSummaryDto
    {
        TotalClicks = currClicks, TotalImpressions = totalImpr,
        AvgCtr = daily.Any() ? daily.Average(d => d.Ctr) : 0,
        AvgPosition = daily.Any() ? daily.Average(d => d.Position) : 0,
        ClicksChangePct = Math.Round(changePct, 1),
        Daily = daily, TopQueries = topQueries, TopPages = topPages,
        QueriesDeclining = queriesDeclining,
        LowCtrQueries = lowCtrQueries,
        LowCtrPages = lowCtrPages,
        SeoInsights = seoInsights.OrderBy(i => i.Priority).ToList()
    });
});

// GSC Indexing ────────────────────────────────────────────────────────────────

marketing.MapPost("/gsc/inspect-url", async (InspectUrlRequest req, IGscService gscService) =>
{
    if (req.SiteId == Guid.Empty)
        return Results.BadRequest(new { message = "siteId is required" });
    if (string.IsNullOrWhiteSpace(req.InspectionUrl))
        return Results.BadRequest(new { message = "inspectionUrl is required" });

    var outcome = await gscService.InspectUrlAsync(req.SiteId, req.InspectionUrl.Trim());
    if (outcome.Result != null) return Results.Ok(outcome.Result);
    return Results.BadRequest(new { message = outcome.ErrorMessage ?? "Inspection failed" });
});

marketing.MapGet("/gsc/sitemaps/{siteId:guid}", async (Guid siteId, IGscService gscService) =>
{
    var sitemaps = await gscService.ListSitemapsAsync(siteId);
    return Results.Ok(sitemaps);
});

marketing.MapPut("/gsc/sitemaps/{siteId:guid}", async (Guid siteId, SubmitSitemapRequest req, IGscService gscService) =>
{
    if (string.IsNullOrWhiteSpace(req.SitemapUrl))
        return Results.BadRequest(new { message = "sitemapUrl is required" });
    var (ok, err) = await gscService.SubmitSitemapAsync(siteId, req.SitemapUrl.Trim());
    return ok ? Results.Ok(new { message = "Sitemap submitted" }) : Results.BadRequest(new { message = err ?? "Failed to submit sitemap" });
});

marketing.MapDelete("/gsc/sitemaps/{siteId:guid}", async (Guid siteId, [FromQuery] string sitemapUrl, IGscService gscService) =>
{
    if (string.IsNullOrWhiteSpace(sitemapUrl))
        return Results.BadRequest(new { message = "sitemapUrl query parameter is required" });
    var ok = await gscService.DeleteSitemapAsync(siteId, sitemapUrl);
    return ok ? Results.NoContent() : Results.BadRequest(new { message = "Failed to delete sitemap" });
});

marketing.MapGet("/gsc/index/overview/{siteId:guid}", async (Guid siteId, ApplicationDbContext db, IGscService gscService) =>
{
    var total = await db.GscUrlIndexRecords.CountAsync(r => r.GscSiteId == siteId);
    var indexed = await db.GscUrlIndexRecords.CountAsync(r => r.GscSiteId == siteId && r.IsIndexed);
    var notIndexed = total - indexed;
    var pct = total == 0 ? 0 : Math.Round(100.0 * indexed / total, 2);

    var today = DateOnly.FromDateTime(DateTime.UtcNow);
    var yday = today.AddDays(-1);
    var snapY = await db.GscIndexDailySnapshots.AsNoTracking().FirstOrDefaultAsync(s => s.GscSiteId == siteId && s.SnapshotDate == yday);
    double? pctY = null;
    double? pctDelta = null;
    if (snapY != null && snapY.TotalTracked > 0)
    {
        pctY = Math.Round(100.0 * snapY.IndexedCount / snapY.TotalTracked, 2);
        pctDelta = Math.Round(pct - pctY.Value, 2);
    }

    var warnings = new List<string>();
    if (snapY != null && snapY.TotalTracked > 0 && pctY is > 0)
    {
        var relDropPct = ((pct - pctY.Value) / pctY.Value) * 100.0;
        if (relDropPct <= -20)
            warnings.Add($"Indexed share fell about {Math.Abs(relDropPct):F0}% relative to yesterday (tracked URLs only).");
    }
    var deindexedMonitored = await db.GscUrlIndexRecords.CountAsync(r => r.GscSiteId == siteId && r.IsMonitored && !r.IsIndexed);
    if (deindexedMonitored > 0)
        warnings.Add($"{deindexedMonitored} monitored URL(s) are currently not indexed.");

    var daily = await db.GscIndexDailySnapshots.AsNoTracking()
        .Where(s => s.GscSiteId == siteId && s.SnapshotDate >= today.AddDays(-89))
        .OrderBy(s => s.SnapshotDate)
        .Select(s => new GscIndexDailyPointDto
        {
            Date = s.SnapshotDate,
            IndexedCount = s.IndexedCount,
            NotIndexedCount = s.NotIndexedCount,
            TotalTracked = s.TotalTracked,
            IndexPercent = s.TotalTracked > 0 ? Math.Round(100.0 * s.IndexedCount / s.TotalTracked, 2) : 0
        })
        .ToListAsync();

    var sitemapsLive = new GscIndexOverviewSitemapsLiveDto();
    try
    {
        var smList = await gscService.ListSitemapsAsync(siteId);
        sitemapsLive.FetchedAtUtc = DateTime.UtcNow;
        sitemapsLive.SitemapCount = smList.Count;
        if (smList.Count > 0 && smList.Any(s => s.PageCount.HasValue))
            sitemapsLive.EstimatedUrlsSubmittedInSitemaps = smList.Where(s => s.PageCount.HasValue).Sum(s => s.PageCount!.Value);
    }
    catch (Exception ex)
    {
        sitemapsLive.Error = ex.Message;
    }

    if (total == 0 && sitemapsLive.SitemapCount > 0)
        warnings.Add("Tracked / Indexed ở trên = URL đã Inspection trong hệ thống. Số sitemap & URL nộp (ước tính) lấy trực tiếp từ API Google bên dưới.");

    return Results.Ok(new GscIndexOverviewDto
    {
        TotalTracked = total,
        IndexedCount = indexed,
        NotIndexedCount = notIndexed,
        IndexPercent = pct,
        Daily = daily,
        Warnings = warnings,
        IndexPercentYesterday = pctY,
        IndexPercentChangeVsYesterday = pctDelta,
        SitemapsLive = sitemapsLive
    });
});

marketing.MapGet("/gsc/index/not-indexed-reasons/{siteId:guid}", async (Guid siteId, ApplicationDbContext db) =>
{
    static string InferNotIndexedSource(string reason)
    {
        var lower = reason.ToLowerInvariant();
        if (lower.Contains("google") || lower.Contains("hệ thống")
            || (lower.Contains("crawled") && lower.Contains("not indexed"))
            || (lower.Contains("discovered - currently not indexed")))
            return "Các hệ thống của Google";
        return "Trang web";
    }

    var reasonCounts = await db.GscUrlIndexRecords.AsNoTracking()
        .Where(r => r.GscSiteId == siteId && !r.IsIndexed)
        .GroupBy(r => string.IsNullOrWhiteSpace(r.ReasonLabel) ? "Không xác định" : r.ReasonLabel!)
        .Select(g => new { Reason = g.Key, PageCount = g.Count() })
        .OrderByDescending(x => x.PageCount)
        .ToListAsync();

    const int trendDays = 14;
    var startUtc = DateTime.UtcNow.Date.AddDays(-(trendDays - 1));

    var trendAgg = await db.GscUrlIndexHistories.AsNoTracking()
        .Where(h => h.GscSiteId == siteId && !h.IsIndexed && h.InspectedAtUtc >= startUtc)
        .GroupBy(h => new
        {
            Day = h.InspectedAtUtc.Date,
            Reason = string.IsNullOrWhiteSpace(h.ReasonLabel) ? "Không xác định" : h.ReasonLabel!
        })
        .Select(g => new { g.Key.Day, g.Key.Reason, Count = g.Count() })
        .ToListAsync();

    var items = reasonCounts.Select(rc =>
    {
        var trend = new List<int>(trendDays);
        for (var i = 0; i < trendDays; i++)
        {
            var day = DateTime.UtcNow.Date.AddDays(-(trendDays - 1 - i));
            var c = trendAgg.Where(t => t.Reason == rc.Reason && t.Day == day).Sum(t => t.Count);
            trend.Add(c);
        }
        return new GscIndexNotIndexedReasonRowDto
        {
            Reason = rc.Reason,
            PageCount = rc.PageCount,
            Source = InferNotIndexedSource(rc.Reason),
            Validation = "Chưa bắt đầu",
            Trend = trend
        };
    }).ToList();

    return Results.Ok(new GscIndexNotIndexedReasonsDto { Items = items });
});

marketing.MapGet("/gsc/index/not-indexed-reason-detail/{siteId:guid}", async (Guid siteId, [FromQuery] string? reason, int? page, int? pageSize, ApplicationDbContext db) =>
{
    static (string Summary, string? LearnMore) ReasonCopy(string r)
    {
        var lower = r.ToLowerInvariant();
        if (lower.Contains("404") || lower.Contains("not found") || lower.Contains("không tìm thấy"))
            return ("Các URL trả lỗi 404 thường không được lập chỉ mục hoặc không được phân phát trên Google.", "https://support.google.com/webmasters/answer/7440203");
        if (lower.Contains("redirect") || lower.Contains("chuyển hướng"))
            return ("Trang có chuỗi chuyển hướng hoặc redirect không mong muốn có thể không được lập chỉ mục đúng ý.", "https://support.google.com/webmasters/answer/7440143");
        if (lower.Contains("robots") || lower.Contains("robot"))
            return ("URL bị chặn bởi robots.txt hoặc thẻ noindex có thể không được lập chỉ mục.", "https://support.google.com/webmasters/answer/7440163");
        if (lower.Contains("crawled") && lower.Contains("not indexed"))
            return ("URL đã được thu thập nhưng Google chọn chưa lập chỉ mục — thường cần cải thiện chất lượng hoặc tín hiệu.", "https://support.google.com/webmasters/answer/7440203");
        return ("Theo dữ liệu URL Inspection đã lưu trong hệ thống, các URL này hiện không được lập chỉ mục với lý do trên.", "https://support.google.com/webmasters/answer/7440203");
    }

    if (string.IsNullOrWhiteSpace(reason) || reason.Length > 2000)
        return Results.BadRequest(new { message = "Query 'reason' is required (max 2000 characters)." });

    var reasonNorm = reason.Trim();
    var baseq = db.GscUrlIndexRecords.AsNoTracking()
        .Where(r => r.GscSiteId == siteId && !r.IsIndexed &&
                    (string.IsNullOrWhiteSpace(r.ReasonLabel) ? "Không xác định" : r.ReasonLabel!) == reasonNorm);

    var p = Math.Max(1, page ?? 1);
    var ps = Math.Clamp(pageSize ?? 50, 1, 100);
    var totalUrls = await baseq.CountAsync();

    DateTime? firstFromRecords = await baseq
        .Select(r => (DateTime?)r.InspectedAtUtc)
        .OrderBy(x => x)
        .FirstOrDefaultAsync();

    DateTime? firstFromHistory = await db.GscUrlIndexHistories.AsNoTracking()
        .Where(h => h.GscSiteId == siteId && !h.IsIndexed &&
                    (string.IsNullOrWhiteSpace(h.ReasonLabel) ? "Không xác định" : h.ReasonLabel!) == reasonNorm)
        .Select(h => (DateTime?)h.InspectedAtUtc)
        .OrderBy(x => x)
        .FirstOrDefaultAsync();

    DateTime? firstDetected = firstFromRecords is null ? firstFromHistory
        : firstFromHistory is null ? firstFromRecords
        : firstFromRecords.Value < firstFromHistory.Value ? firstFromRecords : firstFromHistory;

    var trendStart = DateTime.UtcNow.Date.AddDays(-89);
    var rawTrend = await db.GscUrlIndexHistories.AsNoTracking()
        .Where(h => h.GscSiteId == siteId && !h.IsIndexed &&
                    (string.IsNullOrWhiteSpace(h.ReasonLabel) ? "Không xác định" : h.ReasonLabel!) == reasonNorm &&
                    h.InspectedAtUtc >= trendStart)
        .GroupBy(h => h.InspectedAtUtc.Date)
        .Select(g => new { Day = g.Key, Cnt = g.Count() })
        .OrderBy(x => x.Day)
        .ToListAsync();
    var dailyAffected = rawTrend
        .Select(x => new GscIndexReasonDailyPointDto { Date = DateOnly.FromDateTime(x.Day), AffectedCount = x.Cnt })
        .ToList();

    var urlRows = await baseq
        .OrderByDescending(r => r.InspectedAtUtc)
        .Skip((p - 1) * ps)
        .Take(ps)
        .Select(r => new GscIndexReasonAffectedUrlRowDto
        {
            Id = r.Id,
            Url = r.InspectionUrl,
            LastCrawlTime = r.LastCrawlTime,
            InspectedAtUtc = r.InspectedAtUtc
        })
        .ToListAsync();

    var (summary, learn) = ReasonCopy(reasonNorm);

    return Results.Ok(new GscIndexReasonDetailDto
    {
        Reason = reasonNorm,
        SummaryLine = summary,
        LearnMoreUrl = learn,
        FirstDetectedUtc = firstDetected,
        TotalUrls = totalUrls,
        DailyAffected = dailyAffected,
        Urls = urlRows,
        Page = p,
        PageSize = ps
    });
});

marketing.MapGet("/gsc/index/urls/{siteId:guid}", async (Guid siteId, int? page, int? pageSize, string? q, string? status, ApplicationDbContext db) =>
{
    var p = Math.Max(1, page ?? 1);
    var ps = Math.Clamp(pageSize ?? 25, 1, 100);
    var query = db.GscUrlIndexRecords.Where(r => r.GscSiteId == siteId);
    if (!string.IsNullOrWhiteSpace(q))
        query = query.Where(r => r.InspectionUrl.Contains(q.Trim()));
    if (status == "indexed") query = query.Where(r => r.IsIndexed);
    else if (status == "notIndexed") query = query.Where(r => !r.IsIndexed);
    var total = await query.CountAsync();
    var rows = await query
        .OrderByDescending(r => r.InspectedAtUtc)
        .Skip((p - 1) * ps)
        .Take(ps)
        .Select(r => new GscIndexUrlRowDto
        {
            Id = r.Id,
            Url = r.InspectionUrl,
            Status = r.StatusLabel,
            Reason = r.ReasonLabel,
            LastCheckedUtc = r.InspectedAtUtc,
            IsMonitored = r.IsMonitored
        })
        .ToListAsync();

    if (rows.Count > 0)
    {
        var hashes = rows.Select(r => r.Url).Distinct().ToList();
        var urlToHash = hashes.ToDictionary(u => u, u =>
        {
            var norm = u.Trim().ToLowerInvariant();
            var bytes = System.Security.Cryptography.SHA256.HashData(Encoding.UTF8.GetBytes(norm));
            return Convert.ToHexString(bytes).ToLowerInvariant();
        });
        var hashSet = urlToHash.Values.ToHashSet();
        var histories = await db.GscUrlIndexHistories.AsNoTracking()
            .Where(h => h.GscSiteId == siteId && hashSet.Contains(h.UrlHash))
            .OrderByDescending(h => h.InspectedAtUtc)
            .ToListAsync();
        var byHash = histories.GroupBy(h => h.UrlHash).ToDictionary(g => g.Key, g => g.OrderByDescending(x => x.InspectedAtUtc).ToList());
        foreach (var row in rows)
        {
            if (!urlToHash.TryGetValue(row.Url, out var h) || !byHash.TryGetValue(h, out var list) || list.Count < 2) continue;
            var prev = list[1];
            row.PreviousIsIndexed = prev.IsIndexed;
            row.PreviousCheckedUtc = prev.InspectedAtUtc;
        }
    }

    return Results.Ok(new GscIndexUrlListDto { Total = total, Page = p, PageSize = ps, Items = rows });
});

marketing.MapPatch("/gsc/index/urls/{recordId:guid}/monitored", async (Guid recordId, SetGscUrlMonitoredRequest body, ApplicationDbContext db) =>
{
    var row = await db.GscUrlIndexRecords.FirstOrDefaultAsync(r => r.Id == recordId);
    if (row == null) return Results.NotFound();
    row.IsMonitored = body.IsMonitored;
    if (!body.IsMonitored) row.MonitoredAlertSentAtUtc = null;
    row.UpdatedAt = DateTime.UtcNow;
    await db.SaveChangesAsync();
    return Results.Ok(new { row.Id, row.IsMonitored });
});

marketing.MapPost("/gsc/inspect-url/bulk", async (BulkInspectUrlsRequest req, IGscService gscService) =>
{
    if (req.SiteId == Guid.Empty)
        return Results.BadRequest(new { message = "siteId is required" });
    var urls = req.Urls?.Where(u => !string.IsNullOrWhiteSpace(u)).Select(u => u.Trim()).Distinct(StringComparer.OrdinalIgnoreCase).Take(100).ToList()
               ?? new List<string>();
    if (urls.Count == 0)
        return Results.BadRequest(new { message = "At least one URL is required (max 100)." });
    var delay = Math.Clamp(req.DelayMsBetweenCalls, 0, 5000);
    var summary = await gscService.InspectUrlsBulkAsync(req.SiteId, urls, delay);
    return Results.Ok(summary);
});

marketing.MapPost("/gsc/inspect-url/bulk-upload", async (HttpRequest request, IGscService gscService) =>
{
    if (!request.HasFormContentType)
        return Results.BadRequest(new { message = "multipart/form-data with siteId + file required" });
    if (!Guid.TryParse(request.Form["siteId"].FirstOrDefault(), out var siteId) || siteId == Guid.Empty)
        return Results.BadRequest(new { message = "siteId form field required" });
    var file = request.Form.Files.GetFile("file") ?? request.Form.Files.FirstOrDefault();
    if (file == null || file.Length == 0)
        return Results.BadRequest(new { message = "Empty file" });
    await using var ms = new MemoryStream();
    await file.CopyToAsync(ms);
    var text = Encoding.UTF8.GetString(ms.ToArray());
    var urls = new List<string>();
    foreach (var line in text.Split(new[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
    {
        if (line.StartsWith('#')) continue;
        var part = line.Contains(',') ? line.Split(',')[0].Trim() : line.Trim();
        if (!string.IsNullOrEmpty(part)) urls.Add(part);
    }
    urls = urls.Distinct(StringComparer.OrdinalIgnoreCase).Take(100).ToList();
    if (urls.Count == 0)
        return Results.BadRequest(new { message = "No URLs found in file" });
    var summary = await gscService.InspectUrlsBulkAsync(siteId, urls, 600);
    return Results.Ok(summary);
}).DisableAntiforgery();

// GA4 ─────────────────────────────────────────────────────────────────────────

marketing.MapGet("/ga4/properties", async (ApplicationDbContext db) =>
{
    var props = await db.Ga4Properties.OrderBy(p => p.PropertyName).ToListAsync();
    return Results.Ok(props.Select(p => new Ga4PropertyDto
    {
        Id = p.Id, GoogleConnectionId = p.GoogleConnectionId, PropertyId = p.PropertyId,
        PropertyName = p.PropertyName, AccountName = p.AccountName,
        IsActive = p.IsActive, LastSyncedAtUtc = p.LastSyncedAtUtc,
        LastSyncErrorAtUtc = p.LastSyncErrorAtUtc, LastSyncErrorMessage = p.LastSyncErrorMessage
    }));
});

marketing.MapGet("/ga4/tenant-sync-modules", async (Guid? propertyId, ClaimsPrincipal user, ApplicationDbContext db) =>
{
    Guid? tenantId = null;

    if (propertyId.HasValue)
        tenantId = await db.Ga4Properties.IgnoreQueryFilters().AsNoTracking()
            .Where(p => p.Id == propertyId.Value).Select(p => (Guid?)p.TenantId).FirstOrDefaultAsync();

    if (tenantId == null)
    {
        var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub") ?? "";
        if (!string.IsNullOrEmpty(userId))
            tenantId = await db.Users.IgnoreQueryFilters().AsNoTracking()
                .Where(u => u.Id == userId).Select(u => u.TenantId).FirstOrDefaultAsync();
    }

    if (tenantId == null) return Results.BadRequest(new { message = "Không xác định được tenant — chọn một property GA4 trước" });
    var t = await db.Tenants.AsNoTracking().FirstOrDefaultAsync(x => x.Id == tenantId.Value);
    if (t == null) return Results.NotFound();
    return Results.Ok(new Ga4TenantSyncModulesDto
    {
        Acquisition = t.Ga4SyncModuleAcquisition,
        Engagement = t.Ga4SyncModuleEngagement,
        Events = t.Ga4SyncModuleEvents
    });
});

marketing.MapPut("/ga4/tenant-sync-modules", async (Ga4TenantSyncModulesDto body, Guid? propertyId, ClaimsPrincipal user, ApplicationDbContext db, ILogger<Program> logger) =>
{
    try
    {
        Guid? tenantId = null;

        // 1. Thử lấy tenant từ propertyId (ưu tiên — hoạt động kể cả khi user.TenantId chưa set)
        if (propertyId.HasValue)
        {
            tenantId = await db.Ga4Properties.IgnoreQueryFilters().AsNoTracking()
                .Where(p => p.Id == propertyId.Value).Select(p => (Guid?)p.TenantId).FirstOrDefaultAsync();
        }

        // 2. Fallback: lấy từ user record
        if (tenantId == null)
        {
            var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub") ?? "";
            if (!string.IsNullOrEmpty(userId))
                tenantId = await db.Users.IgnoreQueryFilters().AsNoTracking()
                    .Where(u => u.Id == userId).Select(u => u.TenantId).FirstOrDefaultAsync();
        }

        if (tenantId == null) return Results.BadRequest(new { message = "Không xác định được tenant — chọn một property GA4 trước" });

        var t = await db.Tenants.IgnoreQueryFilters().FirstOrDefaultAsync(x => x.Id == tenantId.Value);
        if (t == null) return Results.BadRequest(new { message = $"Không tìm thấy tenant {tenantId.Value}" });
        t.Ga4SyncModuleAcquisition = body.Acquisition;
        t.Ga4SyncModuleEngagement = body.Engagement;
        t.Ga4SyncModuleEvents = body.Events;
        t.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync();
        return Results.Ok();
    }
    catch (Exception ex)
    {
        logger.LogError(ex, "PUT /ga4/tenant-sync-modules failed");
        return Results.Problem(ex.Message, statusCode: 500);
    }
});

marketing.MapPost("/ga4/sync-properties/{connectionId:guid}", async (Guid connectionId, IGa4Service ga4Service) =>
{
    await ga4Service.SyncPropertiesAsync(connectionId);
    return Results.Ok();
});

marketing.MapPost("/ga4/sync-metrics/{propertyId:guid}", async (Guid propertyId, IGa4Service ga4Service) =>
{
    try
    {
        var end = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(-1));
        await ga4Service.SyncMetricsAsync(propertyId, end.AddDays(-90), end);
        return Results.Ok(new { message = "Synced" });
    }
    catch (Ga4SyncException ex)
    {
        var status = ex.ErrorCode switch
        {
            "RATE_LIMIT" => StatusCodes.Status429TooManyRequests,
            "NO_TOKEN" => StatusCodes.Status401Unauthorized,
            "GA4_INVALID_REQUEST" => StatusCodes.Status400BadRequest,
            _ => StatusCodes.Status502BadGateway
        };
        return Results.Json(new { code = ex.ErrorCode, message = ex.Message }, statusCode: status);
    }
    catch (Exception ex)
    {
        return Results.Problem(ex.Message);
    }
});

marketing.MapGet("/ga4/summary/{propertyId:guid}", async (Guid propertyId, string? from, string? to, ApplicationDbContext db, IGa4Service ga4Service) =>
{
    var prop = await db.Ga4Properties.AsNoTracking().FirstOrDefaultAsync(p => p.Id == propertyId);
    if (prop == null) return Results.NotFound();

    var end = to != null ? DateOnly.Parse(to) : DateOnly.FromDateTime(DateTime.UtcNow.AddDays(-1));
    var start = from != null ? DateOnly.Parse(from) : end.AddDays(-30);
    if (start > end) (start, end) = (end, start);

    var hasDbAgg = await db.Ga4Metrics.AsNoTracking()
        .AnyAsync(m => m.Ga4PropertyId == propertyId && m.Date >= start && m.Date <= end
            && m.PagePath == null && m.SessionSource == null && m.SessionMedium == null
            && m.Country == null && m.DeviceCategory == null && m.SessionDefaultChannelGroup == null && m.EventName == null && m.City == null && m.SessionCampaignName == null);
    if (!hasDbAgg)
    {
        var live = await ga4Service.TryGetDashboardSummaryFromApiAsync(propertyId, start, end);
        if (live != null)
            return Results.Ok(live);
    }

    var periodDays = (end.ToDateTime(TimeOnly.MinValue) - start.ToDateTime(TimeOnly.MinValue)).Days + 1;
    var prevPeriodEnd = start.AddDays(-1);
    var prevPeriodStart = prevPeriodEnd.AddDays(-(periodDays - 1));

    // Property-level daily totals only (exclude all breakdown rows).
    var daily = await db.Ga4Metrics
        .Where(m => m.Ga4PropertyId == propertyId && m.Date >= start && m.Date <= end
            && m.PagePath == null && m.SessionSource == null && m.SessionMedium == null
            && m.Country == null && m.DeviceCategory == null && m.SessionDefaultChannelGroup == null && m.EventName == null && m.City == null && m.SessionCampaignName == null)
        .GroupBy(m => m.Date)
        .Select(g => new Ga4DailyDto
        {
            Date = g.Key,
            Sessions = g.Sum(m => m.Sessions),
            Users = g.Sum(m => m.Users),
            PageViews = g.Sum(m => m.PageViews),
            Conversions = g.Sum(m => m.Conversions),
            EngagedSessions = g.Sum(m => m.EngagedSessions),
            EngagementRate = g.Average(m => m.EngagementRate),
            BounceRate = g.Average(m => m.BounceRate)
        })
        .OrderBy(g => g.Date).ToListAsync();

    var previousDaily = await db.Ga4Metrics
        .Where(m => m.Ga4PropertyId == propertyId && m.Date >= prevPeriodStart && m.Date <= prevPeriodEnd
            && m.PagePath == null && m.SessionSource == null && m.SessionMedium == null
            && m.Country == null && m.DeviceCategory == null && m.SessionDefaultChannelGroup == null && m.EventName == null && m.City == null && m.SessionCampaignName == null)
        .GroupBy(m => m.Date)
        .Select(g => new Ga4DailyDto
        {
            Date = g.Key,
            Sessions = g.Sum(m => m.Sessions),
            Users = g.Sum(m => m.Users),
            PageViews = g.Sum(m => m.PageViews),
            Conversions = g.Sum(m => m.Conversions),
            EngagedSessions = g.Sum(m => m.EngagedSessions),
            EngagementRate = g.Average(m => m.EngagementRate),
            BounceRate = g.Average(m => m.BounceRate)
        })
        .OrderBy(g => g.Date).ToListAsync();

    var topPages = await db.Ga4Metrics
        .Where(m => m.Ga4PropertyId == propertyId && m.Date >= start && m.Date <= end && m.PagePath != null
            && m.SessionSource == null && m.SessionMedium == null
            && m.SessionDefaultChannelGroup == null && m.Country == null && m.DeviceCategory == null && m.EventName == null && m.City == null && m.SessionCampaignName == null)
        .GroupBy(m => m.PagePath)
        .Select(g => new Ga4PageDto
        {
            PagePath = g.Key!,
            PageViews = g.Sum(m => m.PageViews),
            Sessions = g.Sum(m => m.Sessions),
            Users = g.Sum(m => m.Users),
            Conversions = g.Sum(m => m.Conversions),
            AvgSessionDuration = g.Average(m => m.AvgSessionDuration),
            BounceRate = g.Average(m => m.BounceRate)
        })
        .OrderByDescending(g => g.PageViews).Take(20).ToListAsync();

    var topSources = await db.Ga4Metrics
        .Where(m => m.Ga4PropertyId == propertyId && m.Date >= start && m.Date <= end && m.SessionSource != null
            && m.SessionDefaultChannelGroup == null && m.Country == null && m.DeviceCategory == null && m.EventName == null)
        .GroupBy(m => new { m.SessionSource, m.SessionMedium })
        .Select(g => new Ga4SourceDto
        {
            Source = g.Key.SessionSource!,
            Medium = g.Key.SessionMedium ?? "(none)",
            Sessions = g.Sum(m => m.Sessions),
            Conversions = g.Sum(m => m.Conversions)
        })
        .OrderByDescending(g => g.Sessions).Take(10).ToListAsync();

    var topChannels = await db.Ga4Metrics
        .Where(m => m.Ga4PropertyId == propertyId && m.Date >= start && m.Date <= end && m.SessionDefaultChannelGroup != null
            && m.PagePath == null && m.SessionSource == null && m.SessionMedium == null && m.Country == null && m.DeviceCategory == null && m.EventName == null)
        .GroupBy(m => m.SessionDefaultChannelGroup)
        .Select(g => new Ga4ChannelDto
        {
            Channel = g.Key!,
            Sessions = g.Sum(m => m.Sessions),
            Conversions = g.Sum(m => m.Conversions)
        })
        .OrderByDescending(g => g.Sessions).Take(10).ToListAsync();

    var topCountries = await db.Ga4Metrics
        .Where(m => m.Ga4PropertyId == propertyId && m.Date >= start && m.Date <= end && m.Country != null
            && m.PagePath == null && m.SessionSource == null && m.SessionMedium == null && m.DeviceCategory == null && m.SessionDefaultChannelGroup == null && m.EventName == null && m.City == null && m.SessionCampaignName == null)
        .GroupBy(m => m.Country)
        .Select(g => new Ga4CountryDto
        {
            Country = g.Key!,
            Sessions = g.Sum(m => m.Sessions),
            Conversions = g.Sum(m => m.Conversions)
        })
        .OrderByDescending(g => g.Sessions).Take(10).ToListAsync();

    var topCities = await db.Ga4Metrics
        .Where(m => m.Ga4PropertyId == propertyId && m.Date >= start && m.Date <= end && m.City != null
            && m.PagePath == null && m.SessionSource == null && m.SessionMedium == null && m.Country == null && m.DeviceCategory == null && m.SessionDefaultChannelGroup == null && m.EventName == null && m.SessionCampaignName == null)
        .GroupBy(m => m.City)
        .Select(g => new Ga4CityDto
        {
            City = g.Key!,
            Sessions = g.Sum(m => m.Sessions),
            Conversions = g.Sum(m => m.Conversions)
        })
        .OrderByDescending(g => g.Sessions).Take(15).ToListAsync();

    var topDevices = await db.Ga4Metrics
        .Where(m => m.Ga4PropertyId == propertyId && m.Date >= start && m.Date <= end && m.DeviceCategory != null
            && m.PagePath == null && m.SessionSource == null && m.SessionMedium == null && m.Country == null && m.SessionDefaultChannelGroup == null && m.EventName == null && m.City == null && m.SessionCampaignName == null)
        .GroupBy(m => m.DeviceCategory)
        .Select(g => new Ga4DeviceDto
        {
            Device = g.Key!,
            Sessions = g.Sum(m => m.Sessions),
            Conversions = g.Sum(m => m.Conversions)
        })
        .OrderByDescending(g => g.Sessions).Take(10).ToListAsync();

    var topCampaigns = await db.Ga4Metrics
        .Where(m => m.Ga4PropertyId == propertyId && m.Date >= start && m.Date <= end && m.SessionCampaignName != null
            && m.PagePath == null && m.SessionSource == null && m.SessionMedium == null && m.Country == null && m.DeviceCategory == null && m.SessionDefaultChannelGroup == null && m.EventName == null && m.City == null)
        .GroupBy(m => m.SessionCampaignName)
        .Select(g => new Ga4CampaignDto
        {
            Campaign = g.Key!,
            Sessions = g.Sum(m => m.Sessions),
            Conversions = g.Sum(m => m.Conversions)
        })
        .OrderByDescending(g => g.Sessions).Take(15).ToListAsync();

    var topEvents = await db.Ga4Metrics
        .Where(m => m.Ga4PropertyId == propertyId && m.Date >= start && m.Date <= end && m.EventName != null
            && m.PagePath == null && m.SessionSource == null && m.SessionMedium == null && m.Country == null
            && m.DeviceCategory == null && m.SessionDefaultChannelGroup == null)
        .GroupBy(m => m.EventName)
        .Select(g => new Ga4EventDto
        {
            EventName = g.Key!,
            EventCount = g.Sum(m => m.EventCount),
            KeyEvents = g.Sum(m => m.Conversions)
        })
        .OrderByDescending(g => g.EventCount).Take(25).ToListAsync();

    var prevFilter = db.Ga4Metrics.Where(m =>
        m.Ga4PropertyId == propertyId && m.Date >= prevPeriodStart && m.Date <= prevPeriodEnd
        && m.PagePath == null && m.SessionSource == null && m.SessionMedium == null
        && m.Country == null && m.DeviceCategory == null && m.SessionDefaultChannelGroup == null && m.EventName == null && m.City == null && m.SessionCampaignName == null);
    var prevSessions = await prevFilter.SumAsync(m => m.Sessions);
    var prevConversions = await prevFilter.SumAsync(m => m.Conversions);
    var prevEngaged = await prevFilter.SumAsync(m => m.EngagedSessions);
    var prevNewUsers = await prevFilter.SumAsync(m => m.NewUsers);
    var prevAvgEngagementRate = await prevFilter.AnyAsync()
        ? await prevFilter.AverageAsync(m => m.EngagementRate) : 0d;
    var currSessions = daily.Sum(d => d.Sessions);
    var currConversions = daily.Sum(d => d.Conversions);
    var currEngaged = daily.Sum(d => d.EngagedSessions);
    var currNewUsers = daily.Sum(d => d.Users); // NewUsers not in DailyDto — use property-level query
    var currAvgEngagementRate = daily.Any() ? daily.Average(d => d.EngagementRate) : 0d;
    var changePct = prevSessions > 0 ? ((double)(currSessions - prevSessions) / prevSessions) * 100 : 0;
    var convChangePct = prevConversions > 0 ? ((double)(currConversions - prevConversions) / prevConversions) * 100 : 0;
    var engagedChangePct = prevEngaged > 0 ? ((double)(currEngaged - prevEngaged) / prevEngaged) * 100 : 0;
    var engRateChangePct = prevAvgEngagementRate > 0
        ? ((currAvgEngagementRate - prevAvgEngagementRate) / prevAvgEngagementRate) * 100 : 0;
    var sessionConvRate = currSessions > 0 ? (double)currConversions / currSessions : 0;

    // NewUsers — query directly from property-level daily rows (not in Ga4DailyDto)
    var totalNewUsers = await db.Ga4Metrics
        .Where(m => m.Ga4PropertyId == propertyId && m.Date >= start && m.Date <= end
            && m.PagePath == null && m.SessionSource == null && m.SessionMedium == null
            && m.Country == null && m.DeviceCategory == null && m.SessionDefaultChannelGroup == null && m.EventName == null && m.City == null && m.SessionCampaignName == null)
        .SumAsync(m => m.NewUsers);
    var newUsersChangePct = prevNewUsers > 0 ? ((double)(totalNewUsers - prevNewUsers) / prevNewUsers) * 100 : 0;

    return Results.Ok(new Ga4SummaryDto
    {
        TotalSessions = currSessions,
        TotalUsers = daily.Sum(d => d.Users),
        TotalNewUsers = totalNewUsers,
        TotalPageViews = daily.Sum(d => d.PageViews),
        TotalConversions = currConversions,
        TotalEngagedSessions = currEngaged,
        AvgEngagementRate = Math.Round(currAvgEngagementRate, 6),
        SessionConversionRate = Math.Round(sessionConvRate, 4),
        AvgBounceRate = daily.Any() ? daily.Average(d => d.BounceRate) : 0,
        SessionsChangePct = Math.Round(changePct, 1),
        NewUsersChangePct = Math.Round(newUsersChangePct, 1),
        ConversionsChangePct = Math.Round(convChangePct, 1),
        EngagedSessionsChangePct = Math.Round(engagedChangePct, 1),
        EngagementRateChangePct = Math.Round(engRateChangePct, 1),
        LastSyncedAtUtc = prop.LastSyncedAtUtc,
        LastSyncErrorAtUtc = prop.LastSyncErrorAtUtc,
        LastSyncErrorMessage = prop.LastSyncErrorMessage,
        PreviousPeriodStart = prevPeriodStart,
        PreviousPeriodEnd = prevPeriodEnd,
        Daily = daily,
        PreviousDaily = previousDaily,
        TopPages = topPages,
        TopSources = topSources,
        TopChannels = topChannels,
        TopCountries = topCountries,
        TopCities = topCities,
        TopDevices = topDevices,
        TopEvents = topEvents,
        TopCampaigns = topCampaigns
    });
});

// GA4 Realtime ────────────────────────────────────────────────────────────────

marketing.MapGet("/ga4/realtime/{propertyId:guid}", async (Guid propertyId, ApplicationDbContext db, IGa4Service ga4Service, IGoogleAuthService authService) =>
{
    var prop = await db.Ga4Properties
        .Include(p => p.GoogleConnection)
        .FirstOrDefaultAsync(p => p.Id == propertyId);
    if (prop == null) return Results.NotFound();

    var conn = prop.GoogleConnection;
    if (conn == null) return Results.BadRequest(new { message = "Google connection not found" });

    // Làm mới token nếu hết hạn
    if (DateTime.UtcNow >= conn.TokenExpiresAtUtc.AddMinutes(-5))
    {
        if (string.IsNullOrEmpty(conn.RefreshToken))
            return Results.BadRequest(new { message = "Token expired and no refresh token available" });
        var refreshed = await authService.RefreshAccessTokenAsync(conn.RefreshToken);
        if (!refreshed.Success)
            return Results.BadRequest(new { message = "Token refresh failed: " + refreshed.Error });
        conn.AccessToken = refreshed.AccessToken;
        conn.TokenExpiresAtUtc = refreshed.ExpiresAtUtc;
        conn.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync();
    }

    var data = await ga4Service.RunRealtimeReportAsync(conn.AccessToken, prop.PropertyId);
    return Results.Ok(data);
});

// GA4 Funnel ──────────────────────────────────────────────────────────────────

marketing.MapPost("/ga4/funnel/{propertyId:guid}", async (Guid propertyId, Ga4FunnelRequest request, ApplicationDbContext db, IGa4Service ga4Service) =>
{
    var prop = await db.Ga4Properties
        .Include(p => p.GoogleConnection)
        .AsNoTracking()
        .FirstOrDefaultAsync(p => p.Id == propertyId);
    if (prop == null) return Results.NotFound();

    var conn = prop.GoogleConnection;
    if (conn == null || string.IsNullOrEmpty(conn.AccessToken))
        return Results.BadRequest(new { message = "Google connection not found or token missing" });

    if (request.Steps == null || request.Steps.Count == 0)
        return Results.BadRequest(new { message = "At least one funnel step is required" });

    var result = await ga4Service.RunFunnelReportAsync(conn.AccessToken, prop.PropertyId, request);
    return Results.Ok(result);
});

// REPORT SCHEDULES ────────────────────────────────────────────────────────────

marketing.MapGet("/reports", async (ApplicationDbContext db) =>
{
    var schedules = await db.ReportSchedules
        .Include(r => r.GscSite).Include(r => r.Ga4Property)
        .OrderByDescending(r => r.CreatedAt).ToListAsync();

    return Results.Ok(schedules.Select(r => {
        var cronParts = r.CronExpression?.Trim().Split(' ') ?? Array.Empty<string>();
        int cronHour   = cronParts.Length >= 2 && int.TryParse(cronParts[1], out var ch) ? Math.Clamp(ch, 0, 23) : 8;
        int cronMinute = cronParts.Length >= 1 && int.TryParse(cronParts[0], out var cm) ? Math.Clamp(cm, 0, 59) : 0;
        return new ReportScheduleDto
        {
            Id = r.Id, Name = r.Name, ReportType = r.ReportType, Frequency = r.Frequency,
            DayOfWeek = r.DayOfWeek, DayOfMonth = r.DayOfMonth,
            SendHour = cronHour, SendMinute = cronMinute,
            Timezone = r.Timezone, Language = r.Language, Format = r.Format,
            OnlyWhenVariation = r.OnlyWhenVariation, Sections = r.Sections,
            Recipients = r.Recipients, IsActive = r.IsActive,
            LastRunAtUtc = r.LastRunAtUtc, NextRunAtUtc = r.NextRunAtUtc,
            GscSiteUrl = r.GscSite?.SiteUrl, Ga4PropertyName = r.Ga4Property?.PropertyName,
            CreatedAt = r.CreatedAt
        };
    }));
});

marketing.MapPost("/reports", async (CreateReportScheduleRequest req, ClaimsPrincipal user, ApplicationDbContext db) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub")!;
    var (cron, next) = ReportCronHelper.Build(req.Frequency, req.DayOfWeek, req.DayOfMonth, req.SendHour, req.SendMinute);

    var nextRun = next;
    if (req.FirstSendToday && req.FirstSendLocalHour.HasValue)
    {
        try
        {
            var tz = TimeZoneInfo.FindSystemTimeZoneById(req.Timezone);
            var localNow = TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, tz);
            var localFirstSend = localNow.Date.AddHours(req.FirstSendLocalHour.Value).AddMinutes(req.FirstSendLocalMinute ?? 0);
            var utcFirstSend = TimeZoneInfo.ConvertTimeToUtc(localFirstSend, tz);
            if (utcFirstSend > DateTime.UtcNow) nextRun = utcFirstSend;
        }
        catch { /* fallback to cron-calculated next */ }
    }

    var schedule = new ReportSchedule
    {
        UserId = userId, Name = req.Name, ReportType = req.ReportType,
        GscSiteId = req.GscSiteId, Ga4PropertyId = req.Ga4PropertyId,
        Frequency = req.Frequency, DayOfWeek = req.DayOfWeek, DayOfMonth = req.DayOfMonth,
        CronExpression = cron, Timezone = req.Timezone, Language = req.Language,
        Format = req.Format, OnlyWhenVariation = req.OnlyWhenVariation, Sections = req.Sections,
        Recipients = req.Recipients, IsActive = req.IsActive,
        NextRunAtUtc = nextRun
    };
    db.ReportSchedules.Add(schedule);
    await db.SaveChangesAsync();
    await AuditHelper.LogAsync(db, user, "report.create", "ReportSchedule", schedule.Id.ToString(), req.Name);
    return Results.Created($"/api/marketing/reports/{schedule.Id}", new { id = schedule.Id });
});

marketing.MapPut("/reports/{id:guid}", async (Guid id, CreateReportScheduleRequest req, ApplicationDbContext db) =>
{
    var schedule = await db.ReportSchedules.FindAsync(id);
    if (schedule == null) return Results.NotFound();
    var (cron, next) = ReportCronHelper.Build(req.Frequency, req.DayOfWeek, req.DayOfMonth, req.SendHour, req.SendMinute);

    var nextRun = next;
    if (req.FirstSendToday && req.FirstSendLocalHour.HasValue)
    {
        try
        {
            var tz = TimeZoneInfo.FindSystemTimeZoneById(req.Timezone);
            var localNow = TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, tz);
            var localFirstSend = localNow.Date.AddHours(req.FirstSendLocalHour.Value).AddMinutes(req.FirstSendLocalMinute ?? 0);
            var utcFirstSend = TimeZoneInfo.ConvertTimeToUtc(localFirstSend, tz);
            if (utcFirstSend > DateTime.UtcNow) nextRun = utcFirstSend;
        }
        catch { /* fallback to cron-calculated next */ }
    }

    schedule.Name = req.Name; schedule.ReportType = req.ReportType;
    schedule.GscSiteId = req.GscSiteId; schedule.Ga4PropertyId = req.Ga4PropertyId;
    schedule.Frequency = req.Frequency; schedule.DayOfWeek = req.DayOfWeek; schedule.DayOfMonth = req.DayOfMonth;
    schedule.CronExpression = cron; schedule.NextRunAtUtc = nextRun;
    schedule.Timezone = req.Timezone; schedule.Language = req.Language;
    schedule.Format = req.Format; schedule.OnlyWhenVariation = req.OnlyWhenVariation; schedule.Sections = req.Sections;
    schedule.Recipients = req.Recipients; schedule.IsActive = req.IsActive;
    schedule.UpdatedAt = DateTime.UtcNow;
    await db.SaveChangesAsync();
    return Results.Ok();
});

marketing.MapDelete("/reports/{id:guid}", async (Guid id, ClaimsPrincipal user, ApplicationDbContext db) =>
{
    var schedule = await db.ReportSchedules.FindAsync(id);
    if (schedule == null) return Results.NotFound();
    var name = schedule.Name;
    db.ReportSchedules.Remove(schedule);
    await db.SaveChangesAsync();
    await AuditHelper.LogAsync(db, user, "report.delete", "ReportSchedule", id.ToString(), name);
    return Results.NoContent();
});

marketing.MapPost("/reports/{id:guid}/run", async (Guid id, ClaimsPrincipal user, ApplicationDbContext db, IReportService reportService) =>
{
    var name = (await db.ReportSchedules.FindAsync(id))?.Name;
    await reportService.ExecuteScheduledReportAsync(id);
    await AuditHelper.LogAsync(db, user, "report.run.now", "ReportSchedule", id.ToString(), name);
    return Results.Ok();
});

marketing.MapGet("/reports/{id:guid}/pdf", async (Guid id, IReportService reportService) =>
{
    var pdf = await reportService.GeneratePdfAsync(id);
    return Results.File(pdf, "application/pdf", $"report-{id}.pdf");
});

marketing.MapGet("/reports/{id:guid}/preview", async (Guid id, IReportService reportService) =>
{
    var html = await reportService.GenerateReportHtmlAsync(id);
    return Results.Content(html, "text/html");
});

marketing.MapGet("/reports/{id:guid}/executions", async (Guid id, ApplicationDbContext db) =>
{
    var executions = await db.ReportExecutions
        .Include(e => e.ReportSchedule)
        .Where(e => e.ReportScheduleId == id)
        .OrderByDescending(e => e.StartedAtUtc).Take(50).ToListAsync();

    return Results.Ok(executions.Select(e => new ReportExecutionDto
    {
        Id = e.Id, ReportScheduleId = e.ReportScheduleId,
        ScheduleName = e.ReportSchedule.Name,
        StartedAtUtc = e.StartedAtUtc, CompletedAtUtc = e.CompletedAtUtc,
        Status = e.Status, ErrorMessage = e.ErrorMessage, RecipientsCount = e.RecipientsCount
    }));
});

marketing.MapGet("/notifications-feed", async (ApplicationDbContext db, int? limit) =>
{
    var take = Math.Clamp(limit ?? 40, 1, 100);
    var since = DateTime.UtcNow.AddDays(-90);
    const int cap = 200;

    var reportRaw = await (
        from r in db.ReportSchedules
        join e in db.ReportExecutions on r.Id equals e.ReportScheduleId
        where e.CompletedAtUtc != null && e.CompletedAtUtc >= since
        orderby e.CompletedAtUtc descending
        select new { ExecutionId = e.Id, e.CompletedAtUtc, e.Status, e.ErrorMessage, e.RecipientsCount, ScheduleId = r.Id, ScheduleName = r.Name }).Take(cap).ToListAsync();

    var alertRaw = await (
        from a in db.Alerts
        join t in db.AlertTriggers on a.Id equals t.AlertId
        where t.TriggeredAtUtc >= since
        orderby t.TriggeredAtUtc descending
        select new { TriggerId = t.Id, t.TriggeredAtUtc, AlertName = a.Name, t.Message, t.EmailSent, AlertId = a.Id }).Take(cap).ToListAsync();

    var items = reportRaw.Select(r => new NotificationFeedItemDto
    {
        Kind = "report",
        Id = r.ExecutionId,
        AtUtc = r.CompletedAtUtc!.Value,
        Title = r.ScheduleName,
        Status = r.Status,
        Detail = r.Status == "COMPLETED"
            ? (r.RecipientsCount.HasValue ? $"Đã gửi tới {r.RecipientsCount.Value} người nhận" : "Báo cáo đã gửi thành công")
            : (string.IsNullOrWhiteSpace(r.ErrorMessage) ? "Gửi báo cáo thất bại" : r.ErrorMessage!),
        ReportScheduleId = r.ScheduleId
    }).Concat(alertRaw.Select(a => new NotificationFeedItemDto
    {
        Kind = "alert",
        Id = a.TriggerId,
        AtUtc = a.TriggeredAtUtc,
        Title = a.AlertName,
        Detail = a.Message,
        EmailSent = a.EmailSent,
        AlertId = a.AlertId
    }))
        .OrderByDescending(i => i.AtUtc)
        .Take(take)
        .ToList();

    return Results.Ok(items);
});

// ALERTS ──────────────────────────────────────────────────────────────────────

marketing.MapGet("/alerts", async (ApplicationDbContext db) =>
{
    var alerts = await db.Alerts
        .Include(a => a.GscSite).Include(a => a.Ga4Property)
        .OrderByDescending(a => a.CreatedAt).ToListAsync();

    return Results.Ok(alerts.Select(a => new AlertDto
    {
        Id = a.Id, Name = a.Name, MetricType = a.MetricType, Condition = a.Condition,
        Threshold = a.Threshold, CompareWith = a.CompareWith, IsActive = a.IsActive,
        NotificationEmail = a.NotificationEmail, LastTriggeredAtUtc = a.LastTriggeredAtUtc,
        GscSiteUrl = a.GscSite?.SiteUrl, Ga4PropertyName = a.Ga4Property?.PropertyName,
        CreatedAt = a.CreatedAt
    }));
});

marketing.MapPost("/alerts", async (CreateAlertRequest req, ClaimsPrincipal user, ApplicationDbContext db) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub")!;
    var alert = new Alert
    {
        UserId = userId, Name = req.Name, MetricType = req.MetricType,
        GscSiteId = req.GscSiteId, Ga4PropertyId = req.Ga4PropertyId,
        Condition = req.Condition, Threshold = req.Threshold,
        CompareWith = req.CompareWith, IsActive = req.IsActive,
        NotificationEmail = req.NotificationEmail
    };
    db.Alerts.Add(alert);
    await db.SaveChangesAsync();
    return Results.Created($"/api/marketing/alerts/{alert.Id}", new { id = alert.Id });
});

marketing.MapPut("/alerts/{id:guid}", async (Guid id, CreateAlertRequest req, ApplicationDbContext db) =>
{
    var alert = await db.Alerts.FindAsync(id);
    if (alert == null) return Results.NotFound();
    alert.Name = req.Name; alert.MetricType = req.MetricType;
    alert.GscSiteId = req.GscSiteId; alert.Ga4PropertyId = req.Ga4PropertyId;
    alert.Condition = req.Condition; alert.Threshold = req.Threshold;
    alert.CompareWith = req.CompareWith; alert.IsActive = req.IsActive;
    alert.NotificationEmail = req.NotificationEmail; alert.UpdatedAt = DateTime.UtcNow;
    await db.SaveChangesAsync();
    return Results.Ok();
});

marketing.MapDelete("/alerts/{id:guid}", async (Guid id, ApplicationDbContext db) =>
{
    var alert = await db.Alerts.FindAsync(id);
    if (alert == null) return Results.NotFound();
    db.Alerts.Remove(alert);
    await db.SaveChangesAsync();
    return Results.NoContent();
});

marketing.MapGet("/alerts/{id:guid}/triggers", async (Guid id, ApplicationDbContext db) =>
{
    var triggers = await db.AlertTriggers
        .Include(t => t.Alert)
        .Where(t => t.AlertId == id)
        .OrderByDescending(t => t.TriggeredAtUtc).Take(50).ToListAsync();

    return Results.Ok(triggers.Select(t => new AlertTriggerDto
    {
        Id = t.Id, AlertId = t.AlertId, AlertName = t.Alert.Name,
        TriggeredAtUtc = t.TriggeredAtUtc, CurrentValue = t.CurrentValue,
        PreviousValue = t.PreviousValue, ChangePercent = t.ChangePercent,
        Message = t.Message, EmailSent = t.EmailSent
    }));
});

marketing.MapPost("/alerts/{id:guid}/evaluate", async (Guid id, IAlertService alertService) =>
{
    await alertService.EvaluateAlertAsync(id);
    return Results.Ok();
});

// ─── GSC Brand vs Non-Brand ───────────────────────────────────────────────────

marketing.MapGet("/gsc/brand-analysis/{siteId:guid}", async (Guid siteId, string? from, string? to, string? brandKeywords, ApplicationDbContext db, IGscService gscService) =>
{
    var end = to != null ? DateOnly.Parse(to) : DateOnly.FromDateTime(DateTime.UtcNow.AddDays(-1));
    var start = from != null ? DateOnly.Parse(from) : end.AddDays(-30);

    var keywords = (brandKeywords ?? "")
        .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
        .Select(k => k.ToLowerInvariant()).ToList();

    var dbRows = await db.GscMetrics
        .Where(m => m.GscSiteId == siteId && m.Date >= start && m.Date <= end && m.Query != null)
        .Select(m => new { m.Query, m.Clicks, m.Impressions, m.Ctr, m.Position })
        .ToListAsync();

    List<(string? Query, long Clicks, long Impressions, double Ctr, double Position)> rows;
    if (dbRows.Count > 0)
    {
        rows = dbRows.Select(r => (r.Query, r.Clicks, r.Impressions, r.Ctr, r.Position)).ToList();
    }
    else
    {
        var live = await gscService.GetSearchAnalyticsForSiteAsync(siteId, start, end, new[] { "query" }, 25000, "all", "web");
        rows = live.Where(r => !string.IsNullOrEmpty(r.Query))
            .Select(r => (r.Query, r.Clicks, r.Impressions, r.Ctr, r.Position))
            .ToList();
    }

    bool IsBranded(string? q) => keywords.Count > 0 && q != null && keywords.Any(k => q.ToLowerInvariant().Contains(k));

    var branded = rows.Where(r => IsBranded(r.Query)).ToList();
    var nonBranded = rows.Where(r => !IsBranded(r.Query)).ToList();

    return Results.Ok(new GscBrandAnalysisDto
    {
        BrandedClicks = branded.Sum(r => r.Clicks),
        BrandedImpressions = branded.Sum(r => r.Impressions),
        BrandedCtr = branded.Any() ? branded.Average(r => r.Ctr) : 0,
        BrandedAvgPosition = branded.Any() ? branded.Average(r => r.Position) : 0,
        NonBrandedClicks = nonBranded.Sum(r => r.Clicks),
        NonBrandedImpressions = nonBranded.Sum(r => r.Impressions),
        NonBrandedCtr = nonBranded.Any() ? nonBranded.Average(r => r.Ctr) : 0,
        NonBrandedAvgPosition = nonBranded.Any() ? nonBranded.Average(r => r.Position) : 0,
        TopBrandedQueries = branded.GroupBy(r => r.Query!)
            .Select(g => new GscMetricDto { Query = g.Key, Clicks = g.Sum(r => r.Clicks), Impressions = g.Sum(r => r.Impressions), Ctr = g.Average(r => r.Ctr), Position = g.Average(r => r.Position) })
            .OrderByDescending(r => r.Clicks).Take(10).ToList(),
        TopNonBrandedQueries = nonBranded.GroupBy(r => r.Query!)
            .Select(g => new GscMetricDto { Query = g.Key, Clicks = g.Sum(r => r.Clicks), Impressions = g.Sum(r => r.Impressions), Ctr = g.Average(r => r.Ctr), Position = g.Average(r => r.Position) })
            .OrderByDescending(r => r.Clicks).Take(10).ToList()
    });
});

// ─── GSC Content Decay ────────────────────────────────────────────────────────

marketing.MapGet("/gsc/content-decay/{siteId:guid}", async (Guid siteId, string? to, int? days, ApplicationDbContext db, IGscService gscService) =>
{
    var periodDays = days ?? 30;
    var end = to != null ? DateOnly.Parse(to) : DateOnly.FromDateTime(DateTime.UtcNow.AddDays(-1));
    var currStart = end.AddDays(-(periodDays - 1));
    var prevEnd = currStart.AddDays(-1);
    var prevStart = prevEnd.AddDays(-(periodDays - 1));

    List<(string Page, long Clicks, long Impressions, double Position)> currRows;
    var dbCurr = await db.GscMetrics
        .Where(m => m.GscSiteId == siteId && m.Date >= currStart && m.Date <= end && m.Page != null)
        .GroupBy(m => m.Page!)
        .Select(g => new
        {
            Page = g.Key,
            Clicks = g.Sum(m => m.Clicks),
            Impressions = g.Sum(m => m.Impressions),
            Position = g.Sum(m => m.Impressions) > 0 ? g.Sum(m => m.Position * m.Impressions) / g.Sum(m => m.Impressions) : 0d
        })
        .ToListAsync();

    if (dbCurr.Count > 0)
    {
        currRows = dbCurr.Select(r => (r.Page, r.Clicks, r.Impressions, r.Position)).ToList();
    }
    else
    {
        var live = await gscService.GetSearchAnalyticsForSiteAsync(siteId, currStart, end, new[] { "page" }, 25000, "all", "web");
        currRows = live.Where(r => !string.IsNullOrEmpty(r.Page))
            .GroupBy(r => r.Page!)
            .Select(g =>
            {
                var impr = g.Sum(x => x.Impressions);
                return (
                    g.Key,
                    g.Sum(x => x.Clicks),
                    impr,
                    impr > 0 ? g.Sum(x => x.Position * x.Impressions) / impr : 0d
                );
            })
            .ToList();
    }

    Dictionary<string, long> prevRows;
    var dbPrev = await db.GscMetrics
        .Where(m => m.GscSiteId == siteId && m.Date >= prevStart && m.Date <= prevEnd && m.Page != null)
        .GroupBy(m => m.Page!)
        .Select(g => new { Page = g.Key, Clicks = g.Sum(m => m.Clicks) })
        .ToListAsync();
    if (dbPrev.Count > 0)
        prevRows = dbPrev.ToDictionary(x => x.Page, x => x.Clicks);
    else
    {
        var livePrev = await gscService.GetSearchAnalyticsForSiteAsync(siteId, prevStart, prevEnd, new[] { "page" }, 25000, "all", "web");
        prevRows = livePrev.Where(r => !string.IsNullOrEmpty(r.Page))
            .GroupBy(r => r.Page!)
            .ToDictionary(g => g.Key, g => g.Sum(x => x.Clicks));
    }

    var decaying = currRows
        .Where(r => prevRows.TryGetValue(r.Page, out var prev) && prev > 0 && r.Clicks < prev * 0.85)
        .Select(r =>
        {
            var prev = prevRows[r.Page];
            return new GscDecayPageDto
            {
                Page = r.Page,
                CurrentClicks = r.Clicks,
                PreviousClicks = prev,
                ClicksChangePct = Math.Round(((double)(r.Clicks - prev) / prev) * 100, 1),
                CurrentImpressions = r.Impressions,
                CurrentAvgPosition = Math.Round(r.Position, 1)
            };
        })
        .OrderBy(r => r.ClicksChangePct).ToList();

    return Results.Ok(new GscContentDecayDto { DecayingPages = decaying });
});

// ─── GSC Keyword Cannibalization ──────────────────────────────────────────────

marketing.MapGet("/gsc/cannibalization/{siteId:guid}", async (Guid siteId, string? from, string? to, int? minImpressions, ApplicationDbContext db, IGscService gscService) =>
{
    var end = to != null ? DateOnly.Parse(to) : DateOnly.FromDateTime(DateTime.UtcNow.AddDays(-1));
    var start = from != null ? DateOnly.Parse(from) : end.AddDays(-30);
    var minImp = minImpressions ?? 50;

    List<(string Query, string Page, long Impressions, long Clicks, double Position)> rows;

    var dbAgg = await db.GscMetrics
        .Where(m => m.GscSiteId == siteId && m.Date >= start && m.Date <= end && m.Query != null && m.Page != null)
        .GroupBy(m => new { m.Query, m.Page })
        .Select(g => new { g.Key.Query, g.Key.Page, Impressions = g.Sum(m => m.Impressions), Clicks = g.Sum(m => m.Clicks), Position = g.Average(m => m.Position) })
        .Where(r => r.Impressions >= minImp)
        .ToListAsync();

    if (dbAgg.Count > 0)
    {
        rows = dbAgg.Select(r => (r.Query!, r.Page!, r.Impressions, r.Clicks, r.Position)).ToList();
    }
    else
    {
        var live = await gscService.GetSearchAnalyticsForSiteAsync(siteId, start, end, new[] { "query", "page" }, 25000, "all", "web");
        rows = live
            .Where(r => !string.IsNullOrEmpty(r.Query) && !string.IsNullOrEmpty(r.Page))
            .GroupBy(r => new { r.Query, r.Page })
            .Select(g =>
            {
                var impr = g.Sum(x => x.Impressions);
                return (
                    g.Key.Query!,
                    g.Key.Page!,
                    impr,
                    g.Sum(x => x.Clicks),
                    g.Average(x => x.Position)
                );
            })
            .Where(r => r.Item3 >= minImp)
            .ToList();
    }

    var groups = rows
        .GroupBy(r => r.Query)
        .Where(g => g.Count() >= 2)
        .Select(g => new GscCannibalizationGroupDto
        {
            Query = g.Key,
            TotalImpressions = g.Sum(r => r.Impressions),
            TotalClicks = g.Sum(r => r.Clicks),
            CompetingUrls = g.OrderBy(r => r.Position)
                .Select(r => new GscCannibalizationUrlDto { Page = r.Page, Impressions = r.Impressions, Clicks = r.Clicks, AvgPosition = Math.Round(r.Position, 1) })
                .ToList()
        })
        .OrderByDescending(g => g.TotalImpressions).Take(50).ToList();

    return Results.Ok(new GscCannibalizationDto { Groups = groups });
});

marketing.MapPost("/ai/insights", async (AiInsightRequest req, IAiInsightService aiService) =>
{
    var insights = await aiService.GenerateInsightsAsync(req.DataContext, req.Language ?? "vi");
    return Results.Ok(new { insights });
});

marketing.MapGet("/audit-logs", async (ApplicationDbContext db, int page = 1, int pageSize = 50) =>
{
    var total = await db.AuditLogs.CountAsync();
    var logs = await db.AuditLogs
        .OrderByDescending(l => l.OccurredAtUtc)
        .Skip((page - 1) * pageSize).Take(pageSize)
        .Select(l => new { l.Id, l.UserEmail, l.Action, l.EntityType, l.EntityId, l.Detail, l.OccurredAtUtc })
        .ToListAsync();
    return Results.Ok(new { total, page, pageSize, logs });
});

app.Run();

static class AuditHelper
{
    public static async Task LogAsync(ApplicationDbContext db, ClaimsPrincipal user, string action,
        string? entityType = null, string? entityId = null, string? detail = null, HttpContext? httpContext = null)
    {
        var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
        var email = user.FindFirstValue(ClaimTypes.Email) ?? user.FindFirstValue("email");
        Guid? tenantId = null;
        if (Guid.TryParse(user.FindFirstValue("tenantId") ?? user.FindFirstValue("TenantId"), out var tid)) tenantId = tid;
        var ip = httpContext?.Connection.RemoteIpAddress?.ToString();
        db.AuditLogs.Add(new AuditLog
        {
            TenantId = tenantId, UserId = userId, UserEmail = email,
            Action = action, EntityType = entityType, EntityId = entityId,
            Detail = detail, IpAddress = ip
        });
        await db.SaveChangesAsync();
    }
}

static class ReportCronHelper
{
    /// <summary>
    /// Returns (cronExpression, nextRunUtc) based on frequency settings.
    /// DayOfWeek: 1=Mon … 7=Sun (ISO). DayOfMonth: 1–31. SendHour: 0–23 UTC.
    /// </summary>
    public static (string cron, DateTime next) Build(string frequency, int? dayOfWeek, int? dayOfMonth, int sendHour, int sendMinute = 0)
    {
        var h = Math.Clamp(sendHour, 0, 23);
        var m = Math.Clamp(sendMinute, 0, 59);
        var now = DateTime.UtcNow;

        return frequency switch
        {
            "WEEKLY" => BuildWeekly(dayOfWeek ?? 1, h, m, now),
            "MONTHLY" => BuildMonthly(dayOfMonth ?? 1, h, m, now),
            _ => ($"{m} {h} * * *", now.Date.AddDays(1).AddHours(h).AddMinutes(m)) // DAILY
        };
    }

    private static (string, DateTime) BuildWeekly(int isoDow, int h, int m, DateTime now)
    {
        int cronDow = isoDow == 7 ? 0 : isoDow;
        string cron = $"{m} {h} * * {cronDow}";

        int targetDow = isoDow == 7 ? 0 : isoDow;
        int todayDow = (int)now.DayOfWeek;
        int daysUntil = ((targetDow - todayDow + 7) % 7);
        if (daysUntil == 0 && (now.Hour > h || (now.Hour == h && now.Minute >= m))) daysUntil = 7;
        DateTime next = now.Date.AddDays(daysUntil).AddHours(h).AddMinutes(m);
        return (cron, next);
    }

    private static (string, DateTime) BuildMonthly(int dom, int h, int m, DateTime now)
    {
        dom = Math.Clamp(dom, 1, 28);
        string cron = $"{m} {h} {dom} * *";

        DateTime candidate = new DateTime(now.Year, now.Month, Math.Min(dom, DateTime.DaysInMonth(now.Year, now.Month)), h, m, 0, DateTimeKind.Utc);
        if (candidate <= now) candidate = candidate.AddMonths(1);
        int safeDay = Math.Min(dom, DateTime.DaysInMonth(candidate.Year, candidate.Month));
        DateTime next = new DateTime(candidate.Year, candidate.Month, safeDay, h, m, 0, DateTimeKind.Utc);
        return (cron, next);
    }
}
