using Microsoft.AspNetCore.Hosting;
using System.Security.Claims;
using System.Text;
using System.Text.Json;
using System.Net.Http.Json;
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
using XPost.Domain.Enums;
using XPost.Domain.Interfaces;
using XPost.Infrastructure;
using XPost.Infrastructure.Social;
using XPost.WebAPI.Realtime;


var builder = WebApplication.CreateBuilder(args);

builder.Services.AddApplicationServices();
builder.Services.AddInfrastructureServices(builder.Configuration);

builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

builder.Services.AddAuthorization();
builder.Services.AddSingleton<SocialRealtimeBroadcaster>();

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
app.UseStaticFiles();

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

// â”€â”€â”€ AUTH â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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

// â”€â”€â”€ PROFILE â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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

// â”€â”€â”€ POSTS â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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

// â”€â”€â”€ CATEGORIES â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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

// â”€â”€â”€ SOCIAL ACCOUNTS â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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
        AvatarUrl = dto.AvatarUrl,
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
    account.AvatarUrl = dto.AvatarUrl;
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

socialAccounts.MapDelete("/{id:guid}", SocialAccountDisconnectHelper.DisconnectAsync);

// â”€â”€â”€ SOCIAL AUTH + MANAGEMENT â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

// Alias routes to match frontend paths (frontend uses /socialaccounts without hyphen)
app.MapGet("/api/socialaccounts", async (ClaimsPrincipal user, IMediator mediator) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    if (userId == null) return Results.Unauthorized();
    var result = await mediator.Send(new GetActiveSocialAccountsQuery { UserId = userId });
    return Results.Ok(result);
}).RequireAuthorization();

app.MapPost("/api/socialaccounts", async (CreateSocialAccountDto dto, ClaimsPrincipal user, IUnitOfWork unitOfWork) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    if (userId == null) return Results.Unauthorized();
    var account = new SocialAccount
    {
        UserId = userId, Platform = dto.Platform, AccountName = dto.AccountName,
        AccountIdentifier = dto.AccountIdentifier, AvatarUrl = dto.AvatarUrl,
        ApiBaseUrl = dto.ApiBaseUrl, ApiPostEndpoint = dto.ApiPostEndpoint, ApiMethod = dto.ApiMethod,
        AuthType = dto.AuthType, ApiKey = dto.ApiKey, ApiSecret = dto.ApiSecret,
        AccessToken = dto.AccessToken, RefreshToken = dto.RefreshToken,
        TokenExpiredAtUtc = dto.TokenExpiredAtUtc, CustomHeadersJson = dto.CustomHeadersJson,
        FieldMappingJson = dto.FieldMappingJson, IsActive = dto.IsActive, CreatedAt = DateTime.UtcNow
    };
    await unitOfWork.Repository<SocialAccount>().AddAsync(account);
    await unitOfWork.CompleteAsync();
    return Results.Created($"/api/socialaccounts/{account.Id}", new { account.Id });
}).RequireAuthorization();

app.MapPut("/api/socialaccounts/{id:guid}", async (Guid id, UpdateSocialAccountDto dto, ClaimsPrincipal user, IUnitOfWork unitOfWork) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var repo = unitOfWork.Repository<SocialAccount>();
    var accounts = await repo.GetAsync(a => a.Id == id && a.UserId == userId);
    var account = accounts.FirstOrDefault();
    if (account == null) return Results.NotFound();
    account.AccountName = dto.AccountName; account.AccountIdentifier = dto.AccountIdentifier;
    account.AvatarUrl = dto.AvatarUrl; account.ApiBaseUrl = dto.ApiBaseUrl;
    account.ApiPostEndpoint = dto.ApiPostEndpoint; account.ApiMethod = dto.ApiMethod;
    account.AuthType = dto.AuthType; account.ApiKey = dto.ApiKey; account.ApiSecret = dto.ApiSecret;
    account.AccessToken = dto.AccessToken; account.RefreshToken = dto.RefreshToken;
    account.TokenExpiredAtUtc = dto.TokenExpiredAtUtc; account.CustomHeadersJson = dto.CustomHeadersJson;
    account.FieldMappingJson = dto.FieldMappingJson; account.IsActive = dto.IsActive;
    account.UpdatedAt = DateTime.UtcNow;
    await repo.UpdateAsync(account);
    await unitOfWork.CompleteAsync();
    return Results.Ok();
}).RequireAuthorization();

app.MapDelete("/api/socialaccounts/{id:guid}", SocialAccountDisconnectHelper.DisconnectAsync)
    .RequireAuthorization();

var social = app.MapGroup("/api/social").RequireAuthorization();

// Facebook OAuth
social.MapGet("/auth/facebook", (FacebookApiService fb, IConfiguration config) =>
{
    var redirectUri = config["Facebook:RedirectUri"] ?? $"{config["AppConfig:FrontendUrl"] ?? "http://localhost:5173"}/platforms/facebook/callback";
    return Results.Ok(new { url = fb.GetOAuthUrl(redirectUri) });
});

social.MapPost("/auth/facebook/exchange", async (
    [Microsoft.AspNetCore.Mvc.FromBody] FacebookExchangeRequest req,
    ClaimsPrincipal user,
    FacebookApiService fb,
    IConfiguration config) =>
{
    var redirectUri = config["Facebook:RedirectUri"] ?? $"{config["AppConfig:FrontendUrl"] ?? "http://localhost:5173"}/platforms/facebook/callback";
    try
    {
        var (_, pages) = await fb.ExchangeCodeAsync(req.Code, redirectUri);
        return Results.Ok(pages.Select(p => new
        {
            pageId = p.PageId, pageName = p.PageName, pageToken = p.PageToken, pictureUrl = p.PictureUrl,
            instagram = p.Instagram == null ? null : new
            {
                instagramId = p.Instagram.InstagramId,
                username = p.Instagram.Username,
                pictureUrl = p.Instagram.PictureUrl
            }
        }));
    }
    catch (Exception ex)
    {
        return Results.BadRequest(new { message = ex.Message });
    }
});

social.MapPost("/connect/facebook", async (
    [Microsoft.AspNetCore.Mvc.FromBody] SaveFacebookPagesRequest req,
    ClaimsPrincipal user,
    IUnitOfWork unitOfWork) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    if (userId == null) return Results.Unauthorized();
    var repo = unitOfWork.Repository<SocialAccount>();
    foreach (var page in req.Pages)
    {
        var existing = (await repo.GetAsync(a =>
            a.UserId == userId && a.Platform == 1 && a.AccountIdentifier == page.PageId))
            .FirstOrDefault();
        if (existing != null)
        {
            existing.AccessToken = page.PageToken; existing.AccountName = page.PageName;
            existing.AvatarUrl = page.PictureUrl; existing.IsActive = true;
            existing.TokenExpiredAtUtc = null; // clear any stale expiry from a previous disconnect
            existing.UpdatedAt = DateTime.UtcNow;
            await repo.UpdateAsync(existing);
        }
        else
        {
            await repo.AddAsync(new SocialAccount
            {
                UserId = userId, Platform = 1, AccountName = page.PageName,
                AccountIdentifier = page.PageId, AvatarUrl = page.PictureUrl,
                AccessToken = page.PageToken, AuthType = 3, IsActive = true, CreatedAt = DateTime.UtcNow
            });
        }
        if (page.Instagram != null)
        {
            var igExisting = (await repo.GetAsync(a =>
                a.UserId == userId && a.Platform == 3 && a.AccountIdentifier == page.Instagram.InstagramId))
                .FirstOrDefault();
            if (igExisting != null)
            {
                igExisting.AccessToken = page.PageToken; igExisting.AccountName = page.Instagram.Username;
                igExisting.AvatarUrl = page.Instagram.PictureUrl; igExisting.IsActive = true;
                igExisting.RefreshToken = page.PageId; // connected Facebook Page ID
                igExisting.TokenExpiredAtUtc = null; // clear any stale expiry from a previous disconnect
                igExisting.UpdatedAt = DateTime.UtcNow;
                await repo.UpdateAsync(igExisting);
            }
            else
            {
                await repo.AddAsync(new SocialAccount
                {
                    UserId = userId, Platform = 3, AccountName = page.Instagram.Username,
                    AccountIdentifier = page.Instagram.InstagramId, AvatarUrl = page.Instagram.PictureUrl,
                    AccessToken = page.PageToken, RefreshToken = page.PageId,
                    AuthType = 3, IsActive = true, CreatedAt = DateTime.UtcNow
                });
            }
        }
    }
    await unitOfWork.CompleteAsync();
    return Results.Ok(new { message = "Káº¿t ná»‘i thÃ nh cÃ´ng" });
});

social.MapDelete("/disconnect/{id:guid}", SocialAccountDisconnectHelper.DisconnectAsync);

social.MapGet("/meta/connection-health", async (
    ClaimsPrincipal user,
    IUnitOfWork unitOfWork,
    FacebookApiService fb) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    if (userId == null) return Results.Unauthorized();

    var accounts = await unitOfWork.Repository<SocialAccount>().GetAsync(a =>
        a.UserId == userId && a.IsActive && (a.Platform == 1 || a.Platform == 3));

    var result = new List<object>();
    foreach (var account in accounts.OrderBy(a => a.Platform).ThenBy(a => a.AccountName))
    {
        var health = await fb.GetTokenHealthAsync(account.AccessToken ?? "");
        var requiredScopes = FacebookApiService.GetRequiredScopes(account.Platform);
        var granted = new HashSet<string>(health.Scopes, StringComparer.OrdinalIgnoreCase);
        var missingScopes = requiredScopes.Where(scope => !granted.Contains(scope)).ToArray();

        result.Add(new
        {
            account.Id,
            account.Platform,
            account.AccountName,
            account.AccountIdentifier,
            account.AvatarUrl,
            account.IsActive,
            TokenValid = health.IsValid,
            health.ExpiresAtUtc,
            health.AppId,
            health.UserId,
            Scopes = health.Scopes,
            RequiredScopes = requiredScopes,
            MissingScopes = missingScopes,
            ErrorMessage = health.ErrorMessage,
            NeedsReconnect = !health.IsValid || missingScopes.Length > 0,
            CheckedAtUtc = DateTime.UtcNow
        });
    }

    return Results.Ok(result);
});

// Facebook Page Management â€” get account by accountId helper
social.MapGet("/facebook/{accountId}/posts", async (string accountId, ClaimsPrincipal user, IUnitOfWork unitOfWork, FacebookApiService fb) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var account = (await unitOfWork.Repository<SocialAccount>().GetAsync(a => a.UserId == userId && a.AccountIdentifier == accountId && a.Platform == 1 && a.IsActive)).FirstOrDefault();
    if (CheckTokenExpired(account) is { } err) return err;
    var posts = await fb.GetPagePostsAsync(accountId, account!.AccessToken ?? "");
    return Results.Ok(posts);
});

social.MapGet("/facebook/posts/{postId}/comments", async (string postId, string pageAccountId, ClaimsPrincipal user, IUnitOfWork unitOfWork, FacebookApiService fb) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var accounts = await unitOfWork.Repository<SocialAccount>().GetAsync(a => a.UserId == userId && a.AccountIdentifier == pageAccountId && a.Platform == 1);
    var account = accounts.FirstOrDefault();
    if (account == null) return Results.NotFound();
    try
    {
        var comments = await fb.GetPostCommentsAsync(account.AccessToken ?? string.Empty, postId, account.AccountIdentifier ?? string.Empty);
        return Results.Ok(comments);
    }
    catch (Exception ex)
    {
        return Results.BadRequest(new { message = $"Khong the dong bo comment Facebook: {ex.Message}" });
    }
});

social.MapGet("/facebook/posts/{postId}/comments/debug", async (
    string postId,
    string pageAccountId,
    ClaimsPrincipal user,
    IUnitOfWork unitOfWork,
    FacebookApiService fb) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var account = (await unitOfWork.Repository<SocialAccount>().GetAsync(a =>
        a.UserId == userId && a.AccountIdentifier == pageAccountId && a.Platform == 1 && a.IsActive))
        .FirstOrDefault();
    if (account == null) return Results.NotFound();

    var debug = await fb.GetPostCommentsDebugAsync(account.AccessToken ?? "", postId);
    return Results.Ok(debug);
});

social.MapGet("/facebook/comments/{commentId}/debug", async (
    string commentId,
    string pageAccountId,
    ClaimsPrincipal user,
    IUnitOfWork unitOfWork,
    FacebookApiService fb) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var account = (await unitOfWork.Repository<SocialAccount>().GetAsync(a =>
        a.UserId == userId && a.AccountIdentifier == pageAccountId && a.Platform == 1 && a.IsActive))
        .FirstOrDefault();
    if (account == null) return Results.NotFound();

    var debug = await fb.GetCommentDebugAsync(account.AccessToken ?? "", commentId);
    return Results.Ok(debug);
});

social.MapPost("/facebook/{pageAccountId}/comment-counts", async (
    string pageAccountId,
    [Microsoft.AspNetCore.Mvc.FromBody] FacebookCommentCountRequest req,
    ClaimsPrincipal user,
    IUnitOfWork unitOfWork,
    FacebookApiService fb) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var account = (await unitOfWork.Repository<SocialAccount>().GetAsync(a =>
        a.UserId == userId && a.AccountIdentifier == pageAccountId && a.Platform == 1 && a.IsActive))
        .FirstOrDefault();
    if (account == null) return Results.NotFound();

    var counts = await fb.GetPostCommentCountsAsync(account.AccessToken ?? "", req.PostIds ?? []);
    return Results.Ok(counts);
});

social.MapPost("/facebook/comments/{commentId}/reply", async (string commentId, [Microsoft.AspNetCore.Mvc.FromBody] CommentActionRequest req, ClaimsPrincipal user, IUnitOfWork unitOfWork, FacebookApiService fb) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var accounts = await unitOfWork.Repository<SocialAccount>().GetAsync(a => a.UserId == userId && a.AccountIdentifier == req.PageAccountId && a.Platform == 1);
    var account = accounts.FirstOrDefault();
    if (account == null) return Results.NotFound();
    if (string.IsNullOrWhiteSpace(req.Message)) return Results.BadRequest(new { message = "Nội dung trả lời không được trống." });
    try
    {
        var id = await fb.ReplyToCommentAsync(account.AccessToken ?? "", commentId, req.Message.Trim());
        return Results.Ok(new
        {
            id,
            message = req.Message.Trim(),
            isHidden = false,
            createdTime = DateTime.UtcNow,
            fromId = account.AccountIdentifier,
            fromName = account.AccountName,
            fromPicture = account.AvatarUrl,
            parentId = commentId
        });
    }
    catch (Exception ex)
    {
        return Results.BadRequest(new { message = ex.Message });
    }
});

social.MapPost("/facebook/comments/{commentId}/hide", async (string commentId, [Microsoft.AspNetCore.Mvc.FromBody] HideCommentRequest req, ClaimsPrincipal user, IUnitOfWork unitOfWork, FacebookApiService fb) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var accounts = await unitOfWork.Repository<SocialAccount>().GetAsync(a => a.UserId == userId && a.AccountIdentifier == req.PageAccountId && a.Platform == 1);
    var account = accounts.FirstOrDefault();
    if (account == null) return Results.NotFound();
    var ok = await fb.HideCommentAsync(account.AccessToken ?? "", commentId, req.Hide);
    return ok ? Results.Ok() : Results.BadRequest(new { message = "Không thể cập nhật trạng thái bình luận." });
});

social.MapGet("/facebook/{accountId}/conversations", async (string accountId, ClaimsPrincipal user, IUnitOfWork unitOfWork, FacebookApiService fb) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var accounts = await unitOfWork.Repository<SocialAccount>().GetAsync(a => a.UserId == userId && a.AccountIdentifier == accountId && a.Platform == 1);
    var account = accounts.FirstOrDefault();
    if (account == null) return Results.NotFound();
    try
    {
        var conversations = await fb.GetConversationsAsync(accountId, account.AccessToken ?? "");
        return Results.Ok(conversations);
    }
    catch (InvalidOperationException ex)
    {
        return Results.Problem(ex.Message, statusCode: 502);
    }
});

social.MapGet("/facebook/conversations/{conversationId}/messages", async (string conversationId, string pageAccountId, ClaimsPrincipal user, IUnitOfWork unitOfWork, FacebookApiService fb) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var accounts = await unitOfWork.Repository<SocialAccount>().GetAsync(a => a.UserId == userId && a.AccountIdentifier == pageAccountId && a.Platform == 1);
    var account = accounts.FirstOrDefault();
    if (account == null) return Results.NotFound();
    try
    {
        var messages = await fb.GetConversationMessagesAsync(account.AccountIdentifier ?? "", account.AccessToken ?? "", conversationId);
        return Results.Ok(messages);
    }
    catch (InvalidOperationException ex)
    {
        return Results.Problem(ex.Message, statusCode: 502);
    }
});

social.MapPost("/facebook/conversations/{conversationId}/reply", async (string conversationId, [Microsoft.AspNetCore.Mvc.FromBody] MessengerReplyRequest req, ClaimsPrincipal user, IUnitOfWork unitOfWork, FacebookApiService fb) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var accounts = await unitOfWork.Repository<SocialAccount>().GetAsync(a => a.UserId == userId && a.AccountIdentifier == req.PageAccountId && a.Platform == 1);
    var account = accounts.FirstOrDefault();
    if (account == null) return Results.NotFound();
    var ok = await fb.SendMessageAsync(account.AccountIdentifier ?? "", account.AccessToken ?? "", req.RecipientId, req.Message ?? "");
    return ok ? Results.Ok() : Results.BadRequest(new { message = "Không thể gửi tin nhắn Facebook." });
});

// Webhook verification (GET) + event receipt (POST) â€” no auth required
social.MapDelete("/facebook/comments/{commentId}", async (string commentId, string pageAccountId, ClaimsPrincipal user, IUnitOfWork unitOfWork, FacebookApiService fb) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var accounts = await unitOfWork.Repository<SocialAccount>().GetAsync(a => a.UserId == userId && a.AccountIdentifier == pageAccountId && a.Platform == 1);
    var account = accounts.FirstOrDefault();
    if (account == null) return Results.NotFound();
    var ok = await fb.DeleteCommentAsync(account.AccessToken ?? "", commentId);
    return ok ? Results.Ok() : Results.BadRequest(new { message = "Không thể xóa bình luận." });
});



social.MapPost("/instagram/comments/{commentId}/hide", async (string commentId, [Microsoft.AspNetCore.Mvc.FromBody] HideInstagramCommentRequest req, ClaimsPrincipal user, IUnitOfWork unitOfWork, FacebookApiService fb) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var accounts = await unitOfWork.Repository<SocialAccount>().GetAsync(a => a.Id == req.AccountId && a.UserId == userId && a.Platform == 3);
    var account = accounts.FirstOrDefault();
    if (account == null) return Results.NotFound();
    var ok = await fb.HideInstagramCommentAsync(commentId, req.Hide, account.AccessToken ?? "");
    return ok ? Results.Ok() : Results.BadRequest(new { message = "Không thể cập nhật trạng thái bình luận Instagram." });
});

social.MapDelete("/instagram/comments/{commentId}", async (string commentId, Guid accountId, ClaimsPrincipal user, IUnitOfWork unitOfWork, FacebookApiService fb) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var accounts = await unitOfWork.Repository<SocialAccount>().GetAsync(a => a.Id == accountId && a.UserId == userId && a.Platform == 3);
    var account = accounts.FirstOrDefault();
    if (account == null) return Results.NotFound();
    var ok = await fb.DeleteInstagramCommentAsync(commentId, account.AccessToken ?? "");
    return ok ? Results.Ok() : Results.BadRequest(new { message = "Không thể xóa bình luận Instagram." });
});

// â”€â”€ Published Posts with Insights â”€â”€

social.MapGet("/facebook/{pageAccountId}/published-posts", async (
    string pageAccountId, ClaimsPrincipal user, IUnitOfWork unitOfWork, ApplicationDbContext db, FacebookApiService fb,
    int limit = 50, string? since = null, string? after = null, bool all = false,
    string? insightsPeriod = null, long? insightsSinceUnix = null) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var account = (await unitOfWork.Repository<SocialAccount>().GetAsync(
        a => a.UserId == userId && a.AccountIdentifier == pageAccountId && a.Platform == 1 && a.IsActive))
        .FirstOrDefault();
    if (CheckTokenExpired(account) is { } err) return err;

    // Named period takes precedence over raw unix; raw unix used for custom ranges from frontend
    insightsSinceUnix = insightsPeriod switch
    {
        "7days"  => DateTimeOffset.UtcNow.AddDays(-7).ToUnixTimeSeconds(),
        "28days" => DateTimeOffset.UtcNow.AddDays(-28).ToUnixTimeSeconds(),
        "90days" => DateTimeOffset.UtcNow.AddDays(-90).ToUnixTimeSeconds(),
        _        => insightsSinceUnix
    };

    try
    {
        var page = all || limit <= 0
            ? await fb.GetAllPublishedPostsWithInsightsAsync(pageAccountId, account.AccessToken ?? "", since, insightsSinceUnix: insightsSinceUnix)
            : await fb.GetPublishedPostsWithInsightsAsync(pageAccountId, account.AccessToken ?? "", limit, since, after, insightsSinceUnix);

        var posts = page.Posts.ToList();
        if (string.IsNullOrWhiteSpace(after))
        {
            try
            {
                var feedLimit = all || limit <= 0 ? 100 : Math.Max(limit, 50);
                var feedPage = await fb.GetFeedPostsWithInsightsAsync(pageAccountId, account.AccessToken ?? "", feedLimit, since, insightsSinceUnix: insightsSinceUnix);
                posts.AddRange(feedPage.Posts);
            }
            catch
            {
                // /feed is a secondary source; keep published_posts usable if it is unavailable.
            }
        }

        // Facebook's /published_posts can omit some content published through XPost,
        // especially videos/reels where the publish API returns a video id instead of a feed post id.
        // Supplement the page with successful local targets, then de-dupe by id/permalink.
        var localPublishedTargets = await db.Set<PostTarget>()
            .Where(t => t.SocialAccountId == account.Id
                && t.Status == (int)PostTargetStatus.Published
                && t.PublishedPostId != null)
            .Join(db.Set<Post>(), t => t.PostId, p => p.Id, (t, p) => new { Target = t, Post = p })
            .ToListAsync();

        static string? LastIdPart(string? value)
        {
            if (string.IsNullOrWhiteSpace(value)) return null;
            var trimmed = value.Trim();
            var underscore = trimmed.LastIndexOf('_');
            return underscore >= 0 && underscore < trimmed.Length - 1 ? trimmed[(underscore + 1)..] : trimmed;
        }

        static string? FirstLocalImage(string? featuredImageUrl, string? mediaJson)
        {
            if (!string.IsNullOrWhiteSpace(featuredImageUrl)) return featuredImageUrl;
            if (string.IsNullOrWhiteSpace(mediaJson)) return null;
            try
            {
                using var doc = JsonDocument.Parse(mediaJson);
                if (doc.RootElement.ValueKind != JsonValueKind.Array) return null;
                foreach (var item in doc.RootElement.EnumerateArray())
                {
                    if (item.TryGetProperty("mediaType", out var mt)
                        && !string.Equals(mt.GetString(), "image", StringComparison.OrdinalIgnoreCase))
                        continue;
                    if (item.TryGetProperty("url", out var url) && !string.IsNullOrWhiteSpace(url.GetString()))
                        return url.GetString();
                }
            }
            catch { }
            return null;
        }

        static bool SameFacebookPost(FacebookPost post, string? publishedPostId, string? publishedUrl)
        {
            var shortId = LastIdPart(publishedPostId);
            if (!string.IsNullOrWhiteSpace(publishedPostId) && post.Id == publishedPostId) return true;
            if (!string.IsNullOrWhiteSpace(shortId) && post.Id == shortId) return true;
            if (!string.IsNullOrWhiteSpace(post.Permalink))
            {
                if (!string.IsNullOrWhiteSpace(publishedPostId) && post.Permalink.Contains(publishedPostId, StringComparison.OrdinalIgnoreCase)) return true;
                if (!string.IsNullOrWhiteSpace(shortId) && post.Permalink.Contains(shortId, StringComparison.OrdinalIgnoreCase)) return true;
            }
            if (!string.IsNullOrWhiteSpace(publishedUrl))
            {
                if (string.Equals(post.Permalink, publishedUrl, StringComparison.OrdinalIgnoreCase)) return true;
                if (!string.IsNullOrWhiteSpace(shortId) && publishedUrl.Contains(shortId, StringComparison.OrdinalIgnoreCase)) return true;
            }
            return false;
        }

        foreach (var local in localPublishedTargets)
        {
            var target = local.Target;
            if (posts.Any(p => SameFacebookPost(p, target.PublishedPostId, target.PublishedUrl)))
                continue;

            try
            {
                var extraPost = await fb.GetPostDetailWithInsightsAsync(target.PublishedPostId!, account.AccessToken ?? "", insightsSinceUnix);
                var localImage = FirstLocalImage(local.Post.FeaturedImageUrl, local.Post.MediaJson);
                if (string.IsNullOrWhiteSpace(extraPost.FullPicture) && !string.IsNullOrWhiteSpace(localImage))
                    extraPost = extraPost with { FullPicture = localImage };
                posts.Add(extraPost);
            }
            catch
            {
                if (!await fb.PostExistsAsync(account.AccessToken ?? "", target.PublishedPostId!))
                {
                    target.Status = (int)PostTargetStatus.Deleted;
                    target.UpdatedAt = DateTime.UtcNow;
                    await db.SaveChangesAsync();
                    continue;
                }
                var localImage = FirstLocalImage(local.Post.FeaturedImageUrl, local.Post.MediaJson);
                var createdTime = target.ProcessedAtUtc
                    ?? local.Post.PublishedAtUtc
                    ?? local.Post.DisplayStartUtc
                    ?? target.ScheduledTimeUtc;
                posts.Add(new FacebookPost(
                    target.PublishedPostId!,
                    local.Post.Content ?? local.Post.Title,
                    local.Post.Title,
                    localImage,
                    0,
                    0,
                    target.PublishedUrl,
                    createdTime,
                    local.Post.ShareCount,
                    local.Post.ViewCount,
                    local.Post.ViewCount,
                    0,
                    0,
                    0,
                    0,
                    0,
                    0,
                    0,
                    0,
                    0,
                    0,
                    0,
                    local.Post.ViewCount > 0));
            }
        }

        posts = [.. posts
            .GroupBy(p => LastIdPart(p.Id) ?? p.Id)
            .Select(g => g.OrderByDescending(p => p.HasInsightsData).First())
            .OrderByDescending(p => p.CreatedTime)];

        for (var i = 0; i < posts.Count; i++)
        {
            if (!string.IsNullOrWhiteSpace(posts[i].FullPicture)) continue;
            try
            {
                var image = await fb.GetPostAttachmentImageAsync(posts[i].Id, account.AccessToken ?? "");
                if (!string.IsNullOrWhiteSpace(image))
                    posts[i] = posts[i] with { FullPicture = image };
            }
            catch
            {
                // Image enrichment is best-effort; keep metrics and text visible.
            }
        }

        return Results.Ok(new { items = posts, nextCursor = page.NextCursor });
    }
    catch (Exception ex)
    {
        return Results.Problem(ex.Message, statusCode: 502);
    }
});

// â”€â”€ Instagram DM â”€â”€

social.MapGet("/facebook/posts/{postId}/detail", async (
    string postId, string pageAccountId, ClaimsPrincipal user, ApplicationDbContext db, FacebookApiService fb, ILogger<Program> logger) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var account = await db.SocialAccounts.FirstOrDefaultAsync(a =>
        a.UserId == userId && a.AccountIdentifier == pageAccountId && a.Platform == 1 && a.IsActive);
    if (account == null) return Results.NotFound();

    FacebookPost? post = null;
    List<FacebookComment> comments = [];
    string? fbError = null;

    try
    {
        post = await fb.GetPostDetailWithInsightsAsync(postId, account.AccessToken ?? "");
        comments = await fb.GetPostCommentsAsync(account.AccessToken ?? "", postId);
    }
    catch (Exception ex)
    {
        fbError = ex.Message;
    }

    // If FB API returned data, persist snapshot + daily history (best-effort â€” don't fail if tables missing)
    if (post != null)
    {
        try
        {
            var snapshot = await db.FacebookPostSnapshots.FirstOrDefaultAsync(s =>
                s.SocialAccountId == account.Id && s.FacebookPostId == post.Id);
            if (snapshot == null)
            {
                snapshot = new FacebookPostSnapshot
                {
                    SocialAccountId = account.Id, UserId = userId ?? "",
                    PageId = pageAccountId, FacebookPostId = post.Id, CreatedAt = DateTime.UtcNow
                };
                db.FacebookPostSnapshots.Add(snapshot);
            }
            snapshot.Message = post.Message; snapshot.Story = post.Story;
            snapshot.FullPicture = post.FullPicture; snapshot.Permalink = post.Permalink;
            snapshot.CreatedTimeUtc = post.CreatedTime.ToUniversalTime();
            snapshot.LikeCount = post.LikeCount ?? 0; snapshot.CommentCount = post.CommentCount ?? 0;
            snapshot.ShareCount = post.ShareCount; snapshot.Reach = post.Reach;
            snapshot.Views = post.Views; snapshot.VideoViews = post.VideoViews;
            snapshot.Viewers = post.Viewers; snapshot.Follows = post.Follows;
            snapshot.Engagements = post.Engagements; snapshot.Reactions = post.Reactions;
            snapshot.Saves = post.Saves; snapshot.LinkClicks = post.LinkClicks;
            snapshot.WatchTime = post.WatchTime; snapshot.AverageVideoWatchTime = post.AverageVideoWatchTime;
            snapshot.ThreeSecondVideoViews = post.ThreeSecondVideoViews;
            snapshot.EstimatedEarnings = post.EstimatedEarnings; snapshot.HasInsightsData = post.HasInsightsData;
            snapshot.SyncedAtUtc = DateTime.UtcNow; snapshot.UpdatedAt = DateTime.UtcNow;

            // Save daily insight history (upsert by date)
            if (post.HasInsightsData)
            {
                var today = DateOnly.FromDateTime(DateTime.UtcNow);
                var history = await db.FacebookPostInsightHistories.FirstOrDefaultAsync(h =>
                    h.SocialAccountId == account.Id && h.FacebookPostId == post.Id && h.RecordDate == today);
                if (history == null)
                {
                    history = new FacebookPostInsightHistory
                    {
                        SocialAccountId = account.Id, FacebookPostId = post.Id,
                        RecordDate = today, TenantId = account.TenantId, CreatedAt = DateTime.UtcNow
                    };
                    db.FacebookPostInsightHistories.Add(history);
                }
                history.LikeCount = post.LikeCount ?? 0; history.CommentCount = post.CommentCount ?? 0;
                history.ShareCount = post.ShareCount; history.Reach = post.Reach;
                history.Views = post.Views; history.VideoViews = post.VideoViews;
                history.Engagements = post.Engagements; history.Reactions = post.Reactions;
                history.Saves = post.Saves; history.Follows = post.Follows;
                history.LinkClicks = post.LinkClicks; history.UpdatedAt = DateTime.UtcNow;
            }

            await db.SaveChangesAsync();
        }
        catch (Exception dbEx)
        {
            logger.LogWarning(dbEx, "Could not persist post snapshot/history for {PostId} â€” run migrations if tables are missing", post.Id);
        }

        return Results.Ok(new
        {
            post, comments,
            page = new { account.Id, account.AccountName, account.AccountIdentifier, account.AvatarUrl }
        });
    }

    // FB API failed â€” return last known snapshot data
    var cached = await db.FacebookPostSnapshots.FirstOrDefaultAsync(s =>
        s.SocialAccountId == account.Id && s.FacebookPostId == postId);
    if (cached != null)
    {
        var cachedPost = new FacebookPost(
            cached.FacebookPostId, cached.Message, cached.Story, cached.FullPicture,
            cached.LikeCount, cached.CommentCount, cached.Permalink, cached.CreatedTimeUtc,
            cached.ShareCount, cached.Reach, cached.Views, cached.VideoViews,
            cached.Viewers, cached.Follows, cached.Engagements, cached.Reactions,
            cached.Saves, cached.LinkClicks, cached.WatchTime, cached.AverageVideoWatchTime,
            cached.ThreeSecondVideoViews, cached.EstimatedEarnings, cached.HasInsightsData);
        return Results.Ok(new
        {
            post = cachedPost, comments,
            page = new { account.Id, account.AccountName, account.AccountIdentifier, account.AvatarUrl },
            snapshotId = cached.Id, syncedAtUtc = cached.SyncedAtUtc,
            fromCache = true, cacheError = fbError
        });
    }

    return Results.Problem(fbError ?? "KhÃ´ng thá»ƒ táº£i dá»¯ liá»‡u bÃ i viáº¿t.", statusCode: 502);
});

social.MapGet("/facebook/posts/{postId}/insight-history", async (
    string postId, string pageAccountId, ClaimsPrincipal user, ApplicationDbContext db, ILogger<Program> logger) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var account = await db.SocialAccounts.FirstOrDefaultAsync(a =>
        a.UserId == userId && a.AccountIdentifier == pageAccountId && a.Platform == 1 && a.IsActive);
    if (account == null) return Results.NotFound();

    try
    {
        var history = await db.FacebookPostInsightHistories
            .Where(h => h.SocialAccountId == account.Id && h.FacebookPostId == postId)
            .OrderBy(h => h.RecordDate)
            .Select(h => new
            {
                date = h.RecordDate.ToString("yyyy-MM-dd"),
                h.Reach, h.Views, h.VideoViews, h.Engagements,
                h.Reactions, h.CommentCount, h.ShareCount, h.Saves, h.Follows, h.LinkClicks, h.LikeCount
            })
            .ToListAsync();
        return Results.Ok(history);
    }
    catch (Exception ex)
    {
        logger.LogWarning(ex, "Could not query insight history for post {PostId} â€” run migrations if table is missing", postId);
        return Results.Ok(Array.Empty<object>());
    }
});

// â”€â”€ Page Insights â”€â”€

social.MapGet("/facebook/{pageAccountId}/page-insights", async (
    string pageAccountId, ClaimsPrincipal user, IUnitOfWork unitOfWork, FacebookApiService fb,
    string? since = null, string? until = null) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var account = (await unitOfWork.Repository<SocialAccount>().GetAsync(
        a => a.UserId == userId && a.AccountIdentifier == pageAccountId && a.Platform == 1 && a.IsActive))
        .FirstOrDefault();
    if (account == null) return Results.NotFound();
    if (account.TokenExpiredAtUtc.HasValue && account.TokenExpiredAtUtc < DateTime.UtcNow)
        return Results.Problem("Token Ä‘Ã£ háº¿t háº¡n. Vui lÃ²ng káº¿t ná»‘i láº¡i tÃ i khoáº£n.", statusCode: 401);
    var sinceDate = since ?? DateTime.UtcNow.AddDays(-28).ToString("yyyy-MM-dd");
    var untilDate = until ?? DateTime.UtcNow.ToString("yyyy-MM-dd");
    try
    {
        var rows = await fb.GetPageInsightsSafeAsync(pageAccountId, account.AccessToken ?? "", sinceDate, untilDate);
        return Results.Ok(rows);
    }
    catch (Exception ex)
    {
        return Results.Problem(ex.Message, statusCode: 502);
    }
});

// â”€â”€ FB Messenger: mark as read â”€â”€

social.MapGet("/facebook/{pageAccountId}/business-insights", async (
    string pageAccountId, ClaimsPrincipal user, IUnitOfWork unitOfWork, ApplicationDbContext db, FacebookApiService fb,
    string? since = null, string? until = null) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var account = (await unitOfWork.Repository<SocialAccount>().GetAsync(
        a => a.UserId == userId && a.AccountIdentifier == pageAccountId && a.Platform == 1 && a.IsActive))
        .FirstOrDefault();
    if (CheckTokenExpired(account) is { } err) return err;

    var untilDate = DateOnly.TryParse(until, out var parsedUntil) ? parsedUntil : DateOnly.FromDateTime(DateTime.UtcNow);
    var sinceDate = DateOnly.TryParse(since, out var parsedSince) ? parsedSince : untilDate.AddDays(-27);
    if (sinceDate > untilDate) (sinceDate, untilDate) = (untilDate, sinceDate);
    var sinceStr = sinceDate.ToString("yyyy-MM-dd");
    var untilStr = untilDate.ToString("yyyy-MM-dd");

    static string LastIdPart(string value)
    {
        var trimmed = value.Trim();
        var underscore = trimmed.LastIndexOf('_');
        return underscore >= 0 && underscore < trimmed.Length - 1 ? trimmed[(underscore + 1)..] : trimmed;
    }

    static long Metric(IReadOnlyDictionary<string, object> row, string key)
    {
        if (!row.TryGetValue(key, out var value) || value == null) return 0;
        return value switch
        {
            long l => l,
            int i => i,
            double d => (long)d,
            decimal m => (long)m,
            JsonElement { ValueKind: JsonValueKind.Number } n when n.TryGetInt64(out var parsed) => parsed,
            _ => long.TryParse(value.ToString(), out var parsed) ? parsed : 0
        };
    }

    static string? FirstLocalImage(string? featuredImageUrl, string? mediaJson)
    {
        if (!string.IsNullOrWhiteSpace(featuredImageUrl)) return featuredImageUrl;
        if (string.IsNullOrWhiteSpace(mediaJson)) return null;
        try
        {
            using var doc = JsonDocument.Parse(mediaJson);
            if (doc.RootElement.ValueKind != JsonValueKind.Array) return null;
            foreach (var item in doc.RootElement.EnumerateArray())
            {
                if (item.TryGetProperty("mediaType", out var mt)
                    && !string.Equals(mt.GetString(), "image", StringComparison.OrdinalIgnoreCase))
                    continue;
                if (item.TryGetProperty("url", out var url) && !string.IsNullOrWhiteSpace(url.GetString()))
                    return url.GetString();
            }
        }
        catch { }
        return null;
    }

    try
    {
        // Fetch daily series (for sparkline charts) and aggregate totals (for cards) in parallel.
        // Unique metrics like page_impressions_unique cannot be summed across days (overcounts),
        // so total_over_range gives the true deduplicated value for the period.
        var insightRowsTask = fb.GetPageInsightsSafeAsync(pageAccountId, account.AccessToken ?? "", sinceStr, untilStr)
            .ContinueWith(t => t.IsCompletedSuccessfully ? t.Result : []);
        var summaryTask = fb.GetPageInsightsSummarySafeAsync(pageAccountId, account.AccessToken ?? "", sinceStr, untilStr);
        var conversationsTask = fb.GetPageNewConversationsAsync(pageAccountId, account.AccessToken ?? "", sinceStr, untilStr);
        var publishedTask = fb.GetPublishedPostsWithInsightsAsync(pageAccountId, account.AccessToken ?? "", 25, sinceStr)
            .ContinueWith(t => t.IsCompletedSuccessfully ? t.Result : new FacebookApiService.PublishedPostsPage([], null));
        var feedTask = fb.GetFeedPostsWithInsightsAsync(pageAccountId, account.AccessToken ?? "", 25, sinceStr)
            .ContinueWith(t => t.IsCompletedSuccessfully ? t.Result : new FacebookApiService.PublishedPostsPage([], null));

        await Task.WhenAll(insightRowsTask, summaryTask, conversationsTask, publishedTask, feedTask);

        var insightRows = insightRowsTask.Result;
        var summary = summaryTask.Result;
        var conversationsStarted = conversationsTask.Result;

        // For additive metrics, sum daily rows. For unique counts, prefer total_over_range summary.
        long Sum(string key) => insightRows.Sum(r => Metric(r, key));
        long Best(string key) => summary.TryGetValue(key, out var v) && v > 0 ? v : Sum(key);

        var totalViews         = Best("page_impressions");
        var totalReach         = Best("page_impressions_unique");   // true unique viewers
        var viewsFromFollowers = Best("page_impressions_fan");
        var totalVisits        = Best("page_views_total");
        var totalEngagements   = Best("page_post_engagements") > 0 ? Best("page_post_engagements") : Best("page_engaged_users");
        var followerAdds       = Best("page_fan_adds");
        var followerRemoves    = Best("page_fan_removes");
        var pageVideoViews     = Best("page_video_views");
        var pageVideoWatchTimeMs = Sum("page_video_view_time");     // ms, not in total_over_range
        var currentFans        = insightRows.Select(r => Metric(r, "page_fans")).LastOrDefault(v => v > 0);

        var localImages = await db.Set<PostTarget>()
            .Where(t => t.SocialAccountId == account.Id && t.Status == (int)PostTargetStatus.Published && t.PublishedPostId != null)
            .Join(db.Set<Post>(), t => t.PostId, p => p.Id, (t, p) => new { t.PublishedPostId, t.PublishedUrl, p.FeaturedImageUrl, p.MediaJson })
            .ToListAsync();

        var posts = publishedTask.Result.Posts
            .Concat(feedTask.Result.Posts)
            .GroupBy(p => LastIdPart(p.Id))
            .Select(g => g.OrderByDescending(p => p.HasInsightsData).ThenByDescending(p => p.CreatedTime).First())
            .OrderByDescending(p => p.CreatedTime)
            .ToList();

        foreach (var local in localImages)
        {
            if (string.IsNullOrWhiteSpace(local.PublishedPostId)) continue;
            var localShortId = LastIdPart(local.PublishedPostId);
            if (posts.Any(p => LastIdPart(p.Id) == localShortId || p.Id == local.PublishedPostId))
                continue;
            try
            {
                var extraPost = await fb.GetPostDetailWithInsightsAsync(local.PublishedPostId, account.AccessToken ?? "");
                posts.Add(extraPost);
            }
            catch { }
        }

        posts = [.. posts
            .GroupBy(p => LastIdPart(p.Id))
            .Select(g => g.OrderByDescending(p => p.HasInsightsData).ThenByDescending(p => p.CreatedTime).First())
            .OrderByDescending(p => p.CreatedTime)];

        var weeklyPublished = posts.Count(p => p.CreatedTime >= DateTime.UtcNow.AddDays(-7));
        var postViewsFallback = posts.Sum(p => p.Views > 0 ? p.Views : Math.Max(p.Reach, p.VideoViews));
        var postReachFallback = posts.Sum(p => p.Reach);
        var postEngagementFallback = posts.Sum(p =>
            p.Engagements > 0
                ? p.Engagements
                : Math.Max(p.Reactions, p.LikeCount ?? 0) + (p.CommentCount ?? 0) + p.ShareCount);
        var postVideoViewsFallback = posts.Sum(p => Math.Max(p.ThreeSecondVideoViews, p.VideoViews));

        if (totalViews <= 0 && postViewsFallback > 0) totalViews = postViewsFallback;
        if (totalReach <= 0 && postReachFallback > 0) totalReach = postReachFallback;
        if (totalEngagements <= 0 && postEngagementFallback > 0) totalEngagements = postEngagementFallback;
        if (pageVideoViews <= 0 && postVideoViewsFallback > 0) pageVideoViews = postVideoViewsFallback;

        var recent = new List<object>();
        foreach (var post in posts.Take(6))
        {
            var shortId = LastIdPart(post.Id);
            var image = post.FullPicture;
            if (string.IsNullOrWhiteSpace(image))
            {
                var local = localImages.FirstOrDefault(x =>
                    !string.IsNullOrWhiteSpace(x.PublishedPostId) &&
                    (x.PublishedPostId == post.Id || LastIdPart(x.PublishedPostId) == shortId ||
                     (!string.IsNullOrWhiteSpace(x.PublishedUrl) && x.PublishedUrl.Contains(shortId, StringComparison.OrdinalIgnoreCase))));
                image = FirstLocalImage(local?.FeaturedImageUrl, local?.MediaJson);
            }
            if (string.IsNullOrWhiteSpace(image))
            {
                try { image = await fb.GetPostAttachmentImageAsync(post.Id, account.AccessToken ?? ""); }
                catch { image = null; }
            }

            recent.Add(new
            {
                post.Id,
                Text = post.Message ?? post.Story ?? "Facebook post",
                ImageUrl = image,
                post.Permalink,
                post.CreatedTime,
                Views = post.Views > 0 ? post.Views : Math.Max(post.Reach, post.VideoViews),
                LikesAndReactions = post.Reactions > 0 ? post.Reactions : post.LikeCount ?? 0,
                Comments = post.CommentCount ?? 0,
                Shares = post.ShareCount
            });
        }

        var rows = insightRows.Select(r => new
        {
            Date = r.TryGetValue("date", out var date) ? date?.ToString() : null,
            Views = Metric(r, "page_impressions"),
            Reach = Metric(r, "page_impressions_unique"),
            Visits = Metric(r, "page_views_total"),
            Engagements = Math.Max(Metric(r, "page_post_engagements"), Metric(r, "page_engaged_users")),
            Follows = Metric(r, "page_fan_adds"),
            Unfollows = Metric(r, "page_fan_removes")
        }).ToList();

        return Results.Ok(new
        {
            Page = new { account.Id, account.AccountName, account.AccountIdentifier, account.AvatarUrl },
            Since = sinceStr,
            Until = untilStr,
            Cards = new
            {
                Views = new
                {
                    Total = totalViews,
                    Viewers = totalReach,
                    FromFollowers = viewsFromFollowers,
                    FromNonFollowers = Math.Max(0, totalViews - viewsFromFollowers)
                },
                Follows = new { Total = followerAdds, Unfollows = followerRemoves, Net = followerAdds - followerRemoves, Current = currentFans },
                Visits = new { Total = totalVisits },
                Engagements = new
                {
                    Total = totalEngagements,
                    FromFollowers = 0L,       // not available at page-level without additional API
                    FromNonFollowers = 0L
                },
                Video = new
                {
                    ThreeSecondViews = pageVideoViews,
                    WatchTime = pageVideoWatchTimeMs / 1000   // ms â†’ seconds
                },
                Conversations = new { Started = conversationsStarted, NewContacts = 0L, ResponseRate = 0L },
                Conversions = new { Orders = 0L, Leads = 0L, Appointments = 0L }
            },
            WeeklyPlan = new
            {
                Completed = Math.Min(6, weeklyPublished),
                Total = 6,
                Tasks = new[]
                {
                    new { Label = "ÄÄƒng má»™t quáº£ng cÃ¡o", Done = 0, Total = 1 },
                    new { Label = "ÄÄƒng má»™t tin trÃªn Facebook", Done = 0, Total = 1 },
                    new { Label = "ÄÄƒng bÃ i viáº¿t trong tuáº§n", Done = Math.Min(4, weeklyPublished), Total = 4 }
                }
            },
            Series = rows,
            RecentContent = recent
        });
    }
    catch (Exception ex)
    {
        return Results.Problem(ex.Message, statusCode: 502);
    }
});

social.MapPost("/facebook/conversations/{conversationId}/mark-read", async (
    string conversationId, string pageAccountId, string? recipientId, ClaimsPrincipal user, IUnitOfWork unitOfWork, FacebookApiService fb) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var account = (await unitOfWork.Repository<SocialAccount>().GetAsync(
        a => a.UserId == userId && a.AccountIdentifier == pageAccountId && a.Platform == 1 && a.IsActive))
        .FirstOrDefault();
    if (account == null) return Results.NotFound();
    await fb.MarkConversationReadAsync(account.AccountIdentifier ?? "", account.AccessToken ?? "", conversationId, recipientId);
    return Results.Ok();
});

social.MapDelete("/facebook/conversations/{conversationId}", async (
    string conversationId, string pageAccountId, ClaimsPrincipal user, IUnitOfWork unitOfWork, FacebookApiService fb) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var account = (await unitOfWork.Repository<SocialAccount>().GetAsync(
        a => a.UserId == userId && a.AccountIdentifier == pageAccountId && a.Platform == 1 && a.IsActive))
        .FirstOrDefault();
    if (account == null) return Results.NotFound();

    var result = await fb.ArchiveConversationAsync(account.AccessToken ?? "", conversationId);
    return result.Ok
        ? Results.Ok(new { ok = true })
        : result.UnsupportedCapability
            ? Results.Ok(new { ok = true, localOnly = true, message = "Meta không cho app xóa/ẩn hội thoại qua API, đã ẩn hội thoại trên local." })
            : Results.BadRequest(new { message = result.Error ?? "Không thể xóa đoạn hội thoại.", status = result.StatusCode, metaBody = result.MetaBody });
});

// â”€â”€ Instagram Media Insights â”€â”€

social.MapGet("/instagram/media/{mediaId}/insights", async (
    string mediaId, string igAccountId, ClaimsPrincipal user, IUnitOfWork unitOfWork, FacebookApiService fb) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var account = (await unitOfWork.Repository<SocialAccount>().GetAsync(
        a => a.UserId == userId && a.AccountIdentifier == igAccountId && a.Platform == 3 && a.IsActive))
        .FirstOrDefault();
    if (account == null) return Results.NotFound();
    if (account.TokenExpiredAtUtc.HasValue && account.TokenExpiredAtUtc < DateTime.UtcNow)
        return Results.Problem("Token Ä‘Ã£ háº¿t háº¡n. Vui lÃ²ng káº¿t ná»‘i láº¡i tÃ i khoáº£n.", statusCode: 401);
    try
    {
        var insights = await fb.GetInstagramMediaInsightsAsync(mediaId, account.AccessToken ?? "");
        return Results.Ok(insights);
    }
    catch (Exception ex)
    {
        return Results.Problem(ex.Message, statusCode: 502);
    }
});

// â”€â”€ Bulk Comment Actions â”€â”€

social.MapGet("/instagram/{igAccountId}/business-insights", async (
    string igAccountId, ClaimsPrincipal user, IUnitOfWork unitOfWork, FacebookApiService fb,
    string? since = null, string? until = null) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var account = (await unitOfWork.Repository<SocialAccount>().GetAsync(
        a => a.UserId == userId && a.AccountIdentifier == igAccountId && a.Platform == 3 && a.IsActive))
        .FirstOrDefault();
    if (CheckTokenExpired(account, "Instagram") is { } err) return err;

    var untilDate = DateOnly.TryParse(until, out var parsedUntil) ? parsedUntil : DateOnly.FromDateTime(DateTime.UtcNow);
    var sinceDate = DateOnly.TryParse(since, out var parsedSince) ? parsedSince : untilDate.AddDays(-27);
    if (sinceDate > untilDate) (sinceDate, untilDate) = (untilDate, sinceDate);
    var sinceUtc = sinceDate.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc);
    var untilExclusiveUtc = untilDate.AddDays(1).ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc);

    try
    {
        List<InstagramMedia> media;
        try { media = await fb.GetInstagramMediaAsync(igAccountId, account!.AccessToken ?? "", 50); }
        catch { media = []; }

        media = [.. media
            .Where(m => m.Timestamp.ToUniversalTime() >= sinceUtc && m.Timestamp.ToUniversalTime() < untilExclusiveUtc)
            .OrderByDescending(m => m.Timestamp)];

        var insightByMedia = new Dictionary<string, Dictionary<string, long>>();
        foreach (var item in media)
        {
            try { insightByMedia[item.Id] = await fb.GetInstagramMediaInsightsAsync(item.Id, account!.AccessToken ?? ""); }
            catch { insightByMedia[item.Id] = []; }
        }

        long Metric(InstagramMedia item, string key) =>
            insightByMedia.TryGetValue(item.Id, out var metrics) && metrics.TryGetValue(key, out var value) ? value : 0;

        long Engagements(InstagramMedia item)
        {
            var totalInteractions = Metric(item, "total_interactions");
            return totalInteractions > 0 ? totalInteractions : item.LikeCount + item.CommentsCount + Metric(item, "shares") + Metric(item, "saved");
        }

        long Views(InstagramMedia item) => Math.Max(Metric(item, "impressions"), Metric(item, "video_views"));

        var totalViews = media.Sum(Views);
        var totalReach = media.Sum(m => Metric(m, "reach"));
        var totalVisits = media.Sum(m => Metric(m, "profile_visits"));
        var totalEngagements = media.Sum(Engagements);
        var follows = media.Sum(m => Metric(m, "follows"));
        var videoViews = media.Sum(m => Metric(m, "video_views"));
        var saves = media.Sum(m => Metric(m, "saved"));
        var shares = media.Sum(m => Metric(m, "shares"));
        var weeklyPublished = media.Count(m => m.Timestamp >= DateTime.UtcNow.AddDays(-7));

        var rows = media
            .GroupBy(m => m.Timestamp.ToString("yyyy-MM-dd"))
            .OrderBy(g => g.Key)
            .Select(g => new
            {
                Date = g.Key,
                Views = g.Sum(Views),
                Reach = g.Sum(m => Metric(m, "reach")),
                Visits = g.Sum(m => Metric(m, "profile_visits")),
                Engagements = g.Sum(Engagements),
                Follows = g.Sum(m => Metric(m, "follows")),
                Unfollows = 0
            })
            .ToList();

        var recent = media.Take(6).Select(m => new
        {
            m.Id,
            Text = string.IsNullOrWhiteSpace(m.Caption) ? "Instagram media" : m.Caption,
            ImageUrl = string.IsNullOrWhiteSpace(m.ThumbnailUrl) ? m.MediaUrl : m.ThumbnailUrl,
            m.Permalink,
            CreatedTime = m.Timestamp,
            Views = Views(m),
            LikesAndReactions = m.LikeCount,
            Comments = m.CommentsCount,
            Shares = Metric(m, "shares")
        }).ToList();

        return Results.Ok(new
        {
            Page = new { account!.Id, account.AccountName, account.AccountIdentifier, account.AvatarUrl },
            Since = sinceDate.ToString("yyyy-MM-dd"),
            Until = untilDate.ToString("yyyy-MM-dd"),
            Cards = new
            {
                Views = new { Total = totalViews, Viewers = totalReach, FromFollowers = 0, FromNonFollowers = totalViews },
                Follows = new { Total = follows, Unfollows = 0, Net = follows, Current = 0 },
                Visits = new { Total = totalVisits },
                Engagements = new { Total = totalEngagements, FromFollowers = 0, FromNonFollowers = totalEngagements },
                Video = new { ThreeSecondViews = videoViews, WatchTime = 0 },
                Conversations = new { Started = 0, NewContacts = 0, ResponseRate = 0 },
                Conversions = new { Orders = 0, Leads = saves, Appointments = shares }
            },
            WeeklyPlan = new
            {
                Completed = Math.Min(6, weeklyPublished),
                Total = 6,
                Tasks = new[]
                {
                    new { Label = "ÄÄƒng má»™t quáº£ng cÃ¡o", Done = 0, Total = 1 },
                    new { Label = "ÄÄƒng má»™t tin trÃªn Instagram", Done = 0, Total = 1 },
                    new { Label = "ÄÄƒng bÃ i viáº¿t trong tuáº§n", Done = Math.Min(4, weeklyPublished), Total = 4 }
                }
            },
            Series = rows,
            RecentContent = recent
        });
    }
    catch (Exception ex)
    {
        return Results.Problem(ex.Message, statusCode: 502);
    }
});

social.MapPost("/facebook/comments/bulk-hide", async (
    [Microsoft.AspNetCore.Mvc.FromBody] BulkCommentActionRequest req,
    ClaimsPrincipal user, IUnitOfWork unitOfWork, FacebookApiService fb) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var account = (await unitOfWork.Repository<SocialAccount>().GetAsync(
        a => a.UserId == userId && a.AccountIdentifier == req.PageAccountId && a.Platform == 1 && a.IsActive))
        .FirstOrDefault();
    if (account == null) return Results.NotFound();
    var results = new Dictionary<string, bool>();
    await Parallel.ForEachAsync(req.CommentIds, async (id, _) =>
    {
        var ok = await fb.HideCommentAsync(account.AccessToken ?? "", id, req.Hide);
        lock (results) results[id] = ok;
    });
    return Results.Ok(new { results, successCount = results.Values.Count(v => v) });
});

social.MapPost("/facebook/comments/bulk-delete", async (
    [Microsoft.AspNetCore.Mvc.FromBody] BulkCommentActionRequest req,
    ClaimsPrincipal user, IUnitOfWork unitOfWork, FacebookApiService fb) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var account = (await unitOfWork.Repository<SocialAccount>().GetAsync(
        a => a.UserId == userId && a.AccountIdentifier == req.PageAccountId && a.Platform == 1 && a.IsActive))
        .FirstOrDefault();
    if (account == null) return Results.NotFound();
    var results = new Dictionary<string, bool>();
    await Parallel.ForEachAsync(req.CommentIds, async (id, _) =>
    {
        var ok = await fb.DeleteCommentAsync(account.AccessToken ?? "", id);
        lock (results) results[id] = ok;
    });
    return Results.Ok(new { results, successCount = results.Values.Count(v => v) });
});

// â”€â”€ Posts CSV Export â”€â”€

social.MapGet("/facebook/{pageAccountId}/posts/export", async (
    string pageAccountId, ClaimsPrincipal user, IUnitOfWork unitOfWork, FacebookApiService fb,
    string? since = null) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var account = (await unitOfWork.Repository<SocialAccount>().GetAsync(
        a => a.UserId == userId && a.AccountIdentifier == pageAccountId && a.Platform == 1 && a.IsActive))
        .FirstOrDefault();
    if (account == null) return Results.NotFound();
    if (account.TokenExpiredAtUtc.HasValue && account.TokenExpiredAtUtc < DateTime.UtcNow)
        return Results.Problem("Token Ä‘Ã£ háº¿t háº¡n. Vui lÃ²ng káº¿t ná»‘i láº¡i tÃ i khoáº£n.", statusCode: 401);
    try
    {
        var page = await fb.GetAllPublishedPostsWithInsightsAsync(pageAccountId, account.AccessToken ?? "", since);
        var sb = new System.Text.StringBuilder();
        sb.AppendLine("ID,NgÃ y Ä‘Äƒng,Ná»™i dung,Tiáº¿p cáº­n,LÆ°á»£t xem,TÆ°Æ¡ng tÃ¡c,Reactions,BÃ¬nh luáº­n,Chia sáº»,LÆ°u,Click liÃªn káº¿t,LÆ°á»£t theo dÃµi,CÃ³ insights");
        foreach (var p in page.Posts)
        {
            var msg = (p.Message ?? p.Story ?? "").Replace("\"", "\"\"").Replace("\n", " ");
            sb.AppendLine($"\"{p.Id}\",\"{p.CreatedTime:yyyy-MM-dd HH:mm}\",\"{msg}\"," +
                          $"{p.Reach},{p.Views}," +
                          $"{(p.Engagements > 0 ? p.Engagements : Math.Max(p.LikeCount ?? 0, p.Reactions) + (p.CommentCount ?? 0) + p.ShareCount)}," +
                          $"{p.Reactions},{p.CommentCount ?? 0},{p.ShareCount},{p.Saves},{p.LinkClicks},{p.Follows},{p.HasInsightsData}");
        }
        var bytes = System.Text.Encoding.UTF8.GetPreamble().Concat(System.Text.Encoding.UTF8.GetBytes(sb.ToString())).ToArray();
        return Results.File(bytes, "text/csv; charset=utf-8", $"posts_{pageAccountId}_{DateTime.UtcNow:yyyyMMdd}.csv");
    }
    catch (Exception ex)
    {
        return Results.Problem(ex.Message, statusCode: 502);
    }
});

// â”€â”€ Token expiry check helper â”€â”€

static IResult? CheckTokenExpired(SocialAccount? account, string label = "tÃ i khoáº£n")
{
    if (account == null) return Results.NotFound();
    // If AccessToken is present, pass through â€” let the Meta API surface any real expiry.
    // TokenExpiredAtUtc is only set on disconnect; reconnect now clears it.
    if (string.IsNullOrEmpty(account.AccessToken))
        return Results.Problem($"TÃ i khoáº£n {label} chÆ°a cÃ³ Access Token. Vui lÃ²ng káº¿t ná»‘i láº¡i táº¡i trang Platforms.", statusCode: 400);
    return null;
}

social.MapPost("/facebook/posts/{postId}/like", async (
    string postId, [Microsoft.AspNetCore.Mvc.FromBody] FacebookPostActionRequest req,
    ClaimsPrincipal user, IUnitOfWork unitOfWork, FacebookApiService fb) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var account = (await unitOfWork.Repository<SocialAccount>().GetAsync(a =>
        a.UserId == userId && a.AccountIdentifier == req.PageAccountId && a.Platform == 1)).FirstOrDefault();
    if (account == null) return Results.NotFound();

    try
    {
        await fb.LikePostAsync(account.AccessToken ?? "", postId);
        return Results.Ok(new { id = postId });
    }
    catch (Exception ex)
    {
        return Results.BadRequest(new { message = ex.Message });
    }
});

social.MapPost("/facebook/posts/{postId}/comments", async (
    string postId, [Microsoft.AspNetCore.Mvc.FromBody] FacebookPostActionRequest req,
    ClaimsPrincipal user, IUnitOfWork unitOfWork, FacebookApiService fb) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var account = (await unitOfWork.Repository<SocialAccount>().GetAsync(a =>
        a.UserId == userId && a.AccountIdentifier == req.PageAccountId && a.Platform == 1)).FirstOrDefault();
    if (account == null) return Results.NotFound();
    if (string.IsNullOrWhiteSpace(req.Message)) return Results.BadRequest(new { message = "Ná»™i dung bÃ¬nh luáº­n khÃ´ng Ä‘Æ°á»£c trá»‘ng." });

    try
    {
        var id = await fb.CommentOnPostAsync(account.AccessToken ?? "", postId, req.Message.Trim());
        return Results.Ok(new
        {
            id,
            message = req.Message.Trim(),
            isHidden = false,
            createdTime = DateTime.UtcNow,
            fromId = account.AccountIdentifier,
            fromName = account.AccountName,
            fromPicture = account.AvatarUrl
        });
    }
    catch (Exception ex)
    {
        return Results.BadRequest(new { message = ex.Message });
    }
});

social.MapGet("/instagram/{igAccountId}/conversations", async (string igAccountId, ClaimsPrincipal user, IUnitOfWork unitOfWork, FacebookApiService fb) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var account = (await unitOfWork.Repository<SocialAccount>().GetAsync(a => a.UserId == userId && a.AccountIdentifier == igAccountId && a.Platform == 3 && a.IsActive)).FirstOrDefault();
    if (CheckTokenExpired(account, "Instagram") is { } err) return err;
    // RefreshToken stores the connected Facebook Page ID (set during save-pages).
    // For old accounts without it, fall back to finding the Page by matching AccessToken.
    var pageId = account.RefreshToken;
    if (string.IsNullOrEmpty(pageId))
    {
        var fbPage = (await unitOfWork.Repository<SocialAccount>().GetAsync(
            a => a.UserId == userId && a.Platform == 1 && a.AccessToken == account.AccessToken))
            .FirstOrDefault();
        pageId = fbPage?.AccountIdentifier;
    }
    if (string.IsNullOrEmpty(pageId)) return Results.Problem("KhÃ´ng tÃ¬m tháº¥y Facebook Page káº¿t ná»‘i vá»›i tÃ i khoáº£n Instagram nÃ y.", statusCode: 400);
    try
    {
        var convs = await fb.GetInstagramConversationsAsync(pageId, account.AccessToken ?? "", igAccountId);
        return Results.Ok(convs);
    }
    catch (InvalidOperationException ex)
    {
        return Results.Problem(ex.Message, statusCode: 502);
    }
});

social.MapGet("/instagram/conversations/{conversationId}/messages", async (string conversationId, string igAccountId, ClaimsPrincipal user, IUnitOfWork unitOfWork, FacebookApiService fb) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var accounts = await unitOfWork.Repository<SocialAccount>().GetAsync(a => a.UserId == userId && a.AccountIdentifier == igAccountId && a.Platform == 3);
    var account = accounts.FirstOrDefault();
    if (account == null) return Results.NotFound();
    var pageId = account.RefreshToken;
    if (string.IsNullOrEmpty(pageId))
    {
        var fbPage = (await unitOfWork.Repository<SocialAccount>().GetAsync(
            a => a.UserId == userId && a.Platform == 1 && a.AccessToken == account.AccessToken))
            .FirstOrDefault();
        pageId = fbPage?.AccountIdentifier;
    }
    try
    {
        var messages = await fb.GetInstagramConversationMessagesAsync(account.AccessToken ?? "", conversationId, igAccountId, pageId);
        return Results.Ok(messages);
    }
    catch (InvalidOperationException ex)
    {
        return Results.Problem(ex.Message, statusCode: 502);
    }
});

social.MapPost("/instagram/conversations/{conversationId}/mark-read", async (
    string conversationId, string igAccountId, string? recipientId, ClaimsPrincipal user, IUnitOfWork unitOfWork, FacebookApiService fb) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var account = (await unitOfWork.Repository<SocialAccount>().GetAsync(a => a.UserId == userId && a.AccountIdentifier == igAccountId && a.Platform == 3))
        .FirstOrDefault();
    if (account == null) return Results.NotFound();

    var pageId = account.RefreshToken;
    if (string.IsNullOrEmpty(pageId))
    {
        var fbPage = (await unitOfWork.Repository<SocialAccount>().GetAsync(
            a => a.UserId == userId && a.Platform == 1 && a.AccessToken == account.AccessToken))
            .FirstOrDefault();
        pageId = fbPage?.AccountIdentifier;
    }
    if (string.IsNullOrEmpty(pageId)) return Results.BadRequest(new { message = "Không tìm thấy Facebook Page kết nối." });
    if (string.IsNullOrWhiteSpace(recipientId)) return Results.BadRequest(new { message = "Không xác định được người nhận Instagram." });

    var ok = await fb.MarkInstagramConversationReadAsync(pageId, account.AccessToken ?? "", recipientId);
    return ok ? Results.Ok(new { ok = true }) : Results.BadRequest(new { message = "Không thể đánh dấu đã đọc trên Instagram." });
});

social.MapDelete("/instagram/conversations/{conversationId}", async (
    string conversationId, string igAccountId, ClaimsPrincipal user, IUnitOfWork unitOfWork, FacebookApiService fb) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var account = (await unitOfWork.Repository<SocialAccount>().GetAsync(a => a.UserId == userId && a.AccountIdentifier == igAccountId && a.Platform == 3))
        .FirstOrDefault();
    if (account == null) return Results.NotFound();

    // Try to archive on Meta (best-effort). If it fails or is unsupported, still hide locally.
    // Frontend maintains a persistent blocklist so the conversation never reappears in XPost
    // even if Meta still has it (Meta often doesn't allow deletion via API).
    var result = await fb.ArchiveConversationAsync(account.AccessToken ?? "", conversationId);
    return Results.Ok(new
    {
        ok = true,
        localOnly = !result.Ok,
        archivedOnMeta = result.Ok,
        message = result.Ok
            ? "Da an hoi thoai tren Business Manager va local."
            : "Da an hoi thoai tren local (Meta khong ho tro xoa qua API)."
    });
});

social.MapPost("/instagram/conversations/{conversationId}/reply", async (string conversationId, [Microsoft.AspNetCore.Mvc.FromBody] IgDmReplyRequest req, ClaimsPrincipal user, IUnitOfWork unitOfWork, FacebookApiService fb, ILoggerFactory loggerFactory) =>
{
    var logger = loggerFactory.CreateLogger("InstagramDmReply");
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var accounts = await unitOfWork.Repository<SocialAccount>().GetAsync(a => a.UserId == userId && a.AccountIdentifier == req.IgAccountId && a.Platform == 3);
    var account = accounts.FirstOrDefault();
    if (account == null) return Results.NotFound();
    if (string.IsNullOrEmpty(req.Message)) return Results.BadRequest(new { message = "Message is required." });
    var pageId = account.RefreshToken;
    if (string.IsNullOrEmpty(pageId))
    {
        var fbPage = (await unitOfWork.Repository<SocialAccount>().GetAsync(
            a => a.UserId == userId && a.Platform == 1 && a.AccessToken == account.AccessToken))
            .FirstOrDefault();
        pageId = fbPage?.AccountIdentifier;
    }
    if (string.IsNullOrEmpty(pageId)) return Results.BadRequest(new { message = "KhÃ´ng tÃ¬m tháº¥y Facebook Page káº¿t ná»‘i." });

    var activeConversations = await fb.GetInstagramConversationsAsync(pageId, account.AccessToken ?? "", req.IgAccountId);
    var activeConversation = activeConversations.FirstOrDefault(c =>
        c.Id == conversationId ||
        (!string.IsNullOrWhiteSpace(req.RecipientId) && c.ParticipantId == req.RecipientId));
    var effectiveConversationId = activeConversation?.Id ?? conversationId;

    var threadMessages = await fb.GetInstagramConversationMessagesAsync(account.AccessToken ?? "", effectiveConversationId, req.IgAccountId, pageId);
    var recipientId = threadMessages
        .Where(m => !m.IsFromPage && !string.IsNullOrWhiteSpace(m.FromId))
        .OrderByDescending(m => m.CreatedTime)
        .Select(m => m.FromId)
        .FirstOrDefault()
        ?? activeConversation?.ParticipantId
        ?? req.RecipientId;

    if (string.IsNullOrWhiteSpace(recipientId) ||
        recipientId == conversationId ||
        recipientId == pageId ||
        recipientId == account.AccountIdentifier)
    {
        return Results.BadRequest(new
        {
            message = "Không xác định được Instagram-scoped ID của khách. Hãy tải lại hội thoại rồi thử gửi lại."
        });
    }

    var result = await fb.SendInstagramMessageAsync(pageId, account.AccessToken ?? "", recipientId, req.Message);
    logger.LogInformation(
        "Instagram DM reply attempted. Conversation={ConversationId}, EffectiveConversation={EffectiveConversationId}, PageId={PageId}, IgAccountId={IgAccountId}, RequestedRecipient={RequestedRecipient}, ResolvedRecipient={ResolvedRecipient}, MessageCount={MessageCount}, Ok={Ok}, Mode={Mode}, Status={Status}, Error={Error}, MetaBody={MetaBody}",
        conversationId, effectiveConversationId, pageId, account.AccountIdentifier, req.RecipientId, recipientId, threadMessages.Count, result.Ok, result.Mode, result.StatusCode, result.Error, result.MetaBody);
    if (!result.Ok && SocialAccountDisconnectHelper.IsInstagramReplyWindowClosed(result.Error))
    {
        return Results.Ok(new
        {
            ok = false,
            blocked = true,
            code = "IG_REPLY_WINDOW_CLOSED",
            message = "Không thể trả lời Instagram vì cuộc trò chuyện đã ngoài khung thời gian Meta cho phép. Hãy trả lời trực tiếp trên Instagram hoặc chờ khách nhắn lại.",
            mode = result.Mode,
            status = result.StatusCode,
            metaBody = result.MetaBody
        });
    }
    return result.Ok
        ? Results.Ok(new { ok = true, mode = result.Mode })
        : Results.BadRequest(new
        {
            message = result.Error ?? "Không thể gửi tin nhắn Instagram.",
            mode = result.Mode,
            status = result.StatusCode,
            metaBody = result.MetaBody
        });
});

social.MapGet("/publishing/posts", async (ClaimsPrincipal user, IUnitOfWork unitOfWork, int? platform, int? targetStatus, int page = 1, int pageSize = 20) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var posts = (await unitOfWork.Repository<Post>().GetAsync(p => p.UserId == userId)).OrderByDescending(p => p.CreatedAt).ToList();
    var postIds = posts.Select(p => p.Id).ToList();
    var targets = (await unitOfWork.Repository<PostTarget>().GetAsync(t => postIds.Contains(t.PostId))).ToList();
    var accountIds = targets.Select(t => t.SocialAccountId).Distinct().ToList();
    var accounts = (await unitOfWork.Repository<SocialAccount>().GetAsync(a => accountIds.Contains(a.Id))).ToDictionary(a => a.Id);

    if (platform.HasValue)
    {
        var ids = targets.Where(t => accounts.TryGetValue(t.SocialAccountId, out var a) && a.Platform == platform.Value)
            .Select(t => t.PostId).Distinct().ToHashSet();
        posts = posts.Where(p => ids.Contains(p.Id)).ToList();
    }
    if (targetStatus.HasValue)
    {
        var ids = targets.Where(t => t.Status == targetStatus.Value).Select(t => t.PostId).Distinct().ToHashSet();
        posts = posts.Where(p => ids.Contains(p.Id)).ToList();
    }

    var take = Math.Clamp(pageSize, 1, 100);
    var total = posts.Count;
    var items = posts.Skip((Math.Max(page, 1) - 1) * take).Take(take).Select(p => new
    {
        p.Id,
        p.Title,
        p.Content,
        p.FeaturedImageUrl,
        LinkUrl = p.Str1,
        Privacy = p.Str2,
        ContentType = p.Str3,
        p.PostType,
        Tags = p.Description,
        p.MediaJson,
        p.Status,
        p.AllowComment,
        p.CreatedAt,
        p.UpdatedAt,
        Targets = targets.Where(t => t.PostId == p.Id).Select(t => new
        {
            t.Id,
            t.SocialAccountId,
            AccountName = accounts.TryGetValue(t.SocialAccountId, out var a) ? a.AccountName : null,
            Platform = accounts.TryGetValue(t.SocialAccountId, out var a2) ? a2.Platform : 0,
            t.Status,
            t.ScheduledTimeUtc,
            t.ProcessedAtUtc,
            t.PublishedUrl,
            t.PublishedPostId,
            t.LastError,
            t.RetryCount
        }).ToList()
    }).ToList();

    return Results.Ok(new { total, page, pageSize = take, items });
});

static string NormalizeSocialContentType(string? value)
{
    var type = (value ?? "post").Trim().ToLowerInvariant();
    return type is "post" or "story" or "reel" or "bulk_reel" or "crosspost_reel" or "live"
        or "ab_test" or "reminder" or "playlist" or "series"
        ? type
        : "post";
}

static int GetSocialPostType(string type) => type switch
{
    "story" => 1,
    "reel" => 2,
    "bulk_reel" => 3,
    "crosspost_reel" => 4,
    "live" => 5,
    "ab_test" => 6,
    "reminder" => 7,
    "playlist" => 8,
    "series" => 9,
    _ => 0
};

social.MapPost("/publishing/posts", async ([Microsoft.AspNetCore.Mvc.FromBody] UpsertSocialPostRequest req, ClaimsPrincipal user, IUnitOfWork unitOfWork) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    if (userId == null) return Results.Unauthorized();
    var accountIds = req.SocialAccountIds.Distinct().ToList();
    var accounts = await unitOfWork.Repository<SocialAccount>().GetAsync(a => accountIds.Contains(a.Id) && a.UserId == userId && a.IsActive && (a.Platform == 1 || a.Platform == 3));
    if (accounts.Count != accountIds.Count) return Results.BadRequest(new { message = "Tai khoan Facebook/Instagram khong hop le hoac chua ket noi." });

    var contentType = NormalizeSocialContentType(req.ContentType);
    var post = new Post
    {
        UserId = userId,
        Title = string.IsNullOrWhiteSpace(req.Title) ? "Social post" : req.Title.Trim(),
        Content = req.Content,
        Description = req.Tags,
        Slug = $"social-{DateTime.UtcNow:yyyyMMddHHmmss}-{Guid.NewGuid():N}"[..40],
        PostType = GetSocialPostType(contentType),
        FeaturedImageUrl = req.FeaturedImageUrl,
        MediaJson = req.Media?.Any() == true ? JsonSerializer.Serialize(req.Media.Select(m => new { url = m.Url, mediaType = m.MediaType })) : null,
        Str1 = req.LinkUrl,
        Str2 = string.IsNullOrWhiteSpace(req.Privacy) ? "public" : req.Privacy,
        Str3 = contentType,
        Status = req.Status,
        AllowComment = req.AllowComment,
        CreatedAt = DateTime.UtcNow,
        PostTargets = accountIds.Select(id => new PostTarget
        {
            SocialAccountId = id,
            ScheduledTimeUtc = req.ScheduledTimeUtc ?? DateTime.UtcNow,
            Status = (int)PostTargetStatus.Pending,
            CreatedAt = DateTime.UtcNow
        }).ToList()
    };

    await unitOfWork.Repository<Post>().AddAsync(post);
    await unitOfWork.CompleteAsync();
    return Results.Created($"/api/social/publishing/posts/{post.Id}", new { post.Id });
});

social.MapPut("/publishing/posts/{id:guid}", async (Guid id, [Microsoft.AspNetCore.Mvc.FromBody] UpsertSocialPostRequest req, ClaimsPrincipal user, IUnitOfWork unitOfWork) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var post = (await unitOfWork.Repository<Post>().GetAsync(p => p.Id == id && p.UserId == userId)).FirstOrDefault();
    if (post == null) return Results.NotFound();

    var targetRepo = unitOfWork.Repository<PostTarget>();
    var existingTargets = (await targetRepo.GetAsync(t => t.PostId == id)).ToList();
    if (existingTargets.Any(t => t.Status == (int)PostTargetStatus.Processing))
        return Results.BadRequest(new { message = "Bai dang duoc xu ly, vui long thu lai sau." });

    var accountIds = req.SocialAccountIds.Distinct().ToList();
    var accounts = await unitOfWork.Repository<SocialAccount>().GetAsync(a => accountIds.Contains(a.Id) && a.UserId == userId && a.IsActive && (a.Platform == 1 || a.Platform == 3));
    if (accounts.Count != accountIds.Count) return Results.BadRequest(new { message = "Tai khoan Facebook/Instagram khong hop le hoac chua ket noi." });

    post.Title = string.IsNullOrWhiteSpace(req.Title) ? post.Title : req.Title.Trim();
    post.Content = req.Content;
    post.Description = req.Tags;
    var contentType = NormalizeSocialContentType(req.ContentType);
    post.PostType = GetSocialPostType(contentType);
    post.FeaturedImageUrl = req.FeaturedImageUrl;
    post.MediaJson = req.Media?.Any() == true ? JsonSerializer.Serialize(req.Media.Select(m => new { url = m.Url, mediaType = m.MediaType })) : null;
    post.Str1 = req.LinkUrl;
    post.Str2 = string.IsNullOrWhiteSpace(req.Privacy) ? "public" : req.Privacy;
    post.Str3 = contentType;
    post.Status = req.Status;
    post.AllowComment = req.AllowComment;
    post.UpdatedAt = DateTime.UtcNow;
    await unitOfWork.Repository<Post>().UpdateAsync(post);

    foreach (var target in existingTargets.Where(t => t.Status != (int)PostTargetStatus.Published))
        await targetRepo.DeleteAsync(target);

    foreach (var accountId in accountIds)
    {
        if (existingTargets.Any(t => t.SocialAccountId == accountId && t.Status == (int)PostTargetStatus.Published)) continue;
        await targetRepo.AddAsync(new PostTarget
        {
            PostId = post.Id,
            SocialAccountId = accountId,
            ScheduledTimeUtc = req.ScheduledTimeUtc ?? DateTime.UtcNow,
            Status = (int)PostTargetStatus.Pending,
            CreatedAt = DateTime.UtcNow
        });
    }

    await unitOfWork.CompleteAsync();
    return Results.Ok(new { post.Id });
});

social.MapDelete("/publishing/posts/{id:guid}", async (Guid id, ClaimsPrincipal user, IUnitOfWork unitOfWork) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var post = (await unitOfWork.Repository<Post>().GetAsync(p => p.Id == id && p.UserId == userId)).FirstOrDefault();
    if (post == null) return Results.NotFound();
    var targets = await unitOfWork.Repository<PostTarget>().GetAsync(t => t.PostId == id);
    if (targets.Any(t => t.Status == (int)PostTargetStatus.Processing))
        return Results.BadRequest(new { message = "Bai dang duoc xu ly, khong the xoa." });
    await unitOfWork.Repository<Post>().DeleteAsync(post);
    await unitOfWork.CompleteAsync();
    return Results.NoContent();
});

social.MapPost("/publishing/posts/{id:guid}/publish", async (Guid id, [Microsoft.AspNetCore.Mvc.FromBody] SocialPublishRequest req, ClaimsPrincipal user, IMediator mediator) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub") ?? "";
    var result = await mediator.Send(new PublishPostCommand { PostId = id, UserId = userId, SocialAccountIds = req.SocialAccountIds, ScheduledTimeUtc = req.ScheduledTimeUtc });
    return result.Success ? Results.Ok(result) : Results.BadRequest(result);
});

social.MapPut("/publishing/targets/{id:guid}/reschedule", async (Guid id, [Microsoft.AspNetCore.Mvc.FromBody] RescheduleSocialTargetRequest req, ClaimsPrincipal user, IUnitOfWork unitOfWork) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var target = (await unitOfWork.Repository<PostTarget>().GetAsync(t => t.Id == id)).FirstOrDefault();
    if (target == null) return Results.NotFound();
    var post = (await unitOfWork.Repository<Post>().GetAsync(p => p.Id == target.PostId && p.UserId == userId)).FirstOrDefault();
    if (post == null) return Results.NotFound();
    if (target.Status != (int)PostTargetStatus.Pending && target.Status != (int)PostTargetStatus.Failed)
        return Results.BadRequest(new { message = "Chi co the doi lich bai cho dang hoac loi." });
    target.ScheduledTimeUtc = req.ScheduledTimeUtc;
    target.Status = (int)PostTargetStatus.Pending;
    target.LastError = null;
    target.RetryCount = 0;
    target.UpdatedAt = DateTime.UtcNow;
    await unitOfWork.Repository<PostTarget>().UpdateAsync(target);
    await unitOfWork.CompleteAsync();
    return Results.Ok();
});

social.MapDelete("/publishing/targets/{id:guid}", async (Guid id, ClaimsPrincipal user, IUnitOfWork unitOfWork) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var target = (await unitOfWork.Repository<PostTarget>().GetAsync(t => t.Id == id)).FirstOrDefault();
    if (target == null) return Results.NotFound();
    var post = (await unitOfWork.Repository<Post>().GetAsync(p => p.Id == target.PostId && p.UserId == userId)).FirstOrDefault();
    if (post == null) return Results.NotFound();
    if (target.Status == (int)PostTargetStatus.Processing)
        return Results.BadRequest(new { message = "Bai dang duoc xu ly, khong the huy." });
    await unitOfWork.Repository<PostTarget>().DeleteAsync(target);
    await unitOfWork.CompleteAsync();
    return Results.NoContent();
});

app.MapGet("/api/social/facebook/webhook", (HttpRequest request, IConfiguration config) =>
{
    var verifyToken = config["Facebook:WebhookVerifyToken"] ?? "xpost_webhook_verify";
    var mode = request.Query["hub.mode"].FirstOrDefault() ?? request.Query["hub_mode"].FirstOrDefault();
    var token = request.Query["hub.verify_token"].FirstOrDefault() ?? request.Query["hub_verify_token"].FirstOrDefault();
    var challenge = request.Query["hub.challenge"].FirstOrDefault() ?? request.Query["hub_challenge"].FirstOrDefault();

    if (mode == "subscribe" && token == verifyToken)
        return Results.Content(challenge ?? "", "text/plain");
    return Results.Forbid();
});

app.MapPost("/api/social/facebook/webhook", async (HttpContext ctx, SocialRealtimeBroadcaster realtime, ILoggerFactory loggerFactory, SocialAuthorCacheService authorCache) =>
{
    var logger = loggerFactory.CreateLogger("MetaWebhook");
    using var doc = await JsonDocument.ParseAsync(ctx.Request.Body);
    var root = doc.RootElement.Clone();

    static string? ReadString(JsonElement element, params string[] names)
    {
        foreach (var name in names)
        {
            if (element.ValueKind != JsonValueKind.Object || !element.TryGetProperty(name, out var value)) continue;
            if (value.ValueKind == JsonValueKind.String) return value.GetString();
            if (value.ValueKind == JsonValueKind.Number) return value.ToString();
        }
        return null;
    }

    static (string? Id, string? Name, string? Picture) ExtractWebhookAuthor(JsonElement value)
    {
        string? id = null;
        string? name = null;
        string? picture = null;

        if (value.TryGetProperty("from", out var from) && from.ValueKind == JsonValueKind.Object)
        {
            id = ReadString(from, "id");
            name = ReadString(from, "name", "username");
            if (from.TryGetProperty("picture", out var pic))
            {
                if (pic.TryGetProperty("data", out var data)) picture = ReadString(data, "url");
                picture ??= ReadString(pic, "url");
            }
        }

        id ??= ReadString(value, "sender_id", "user_id", "commenter_id", "actor_id", "author_id");
        name ??= ReadString(value, "sender_name", "user_name", "commenter_name", "actor_name", "author_name", "username", "name");
        picture ??= ReadString(value, "profile_pic", "profile_picture_url", "picture");
        return (id, name, picture);
    }

    var obj = root.TryGetProperty("object", out var objectElement)
        ? objectElement.GetString() ?? "unknown"
        : "unknown";

    string? pageId = null;
    string? field = null;
    if (root.TryGetProperty("entry", out var entries) && entries.ValueKind == JsonValueKind.Array && entries.GetArrayLength() > 0)
    {
        foreach (var entry in entries.EnumerateArray())
        {
            var entryPageId = entry.TryGetProperty("id", out var idEl) ? idEl.GetString() : null;
            pageId ??= entryPageId;

            // Extract author info from feed/comment changes
            if (entry.TryGetProperty("changes", out var changes) && changes.ValueKind == JsonValueKind.Array)
            {
                foreach (var change in changes.EnumerateArray())
                {
                    if (field == null && change.TryGetProperty("field", out var fieldEl))
                        field = fieldEl.GetString();

                    if (!change.TryGetProperty("value", out var val)) continue;

                    if (!string.IsNullOrWhiteSpace(entryPageId))
                    {
                        var commentId = ReadString(val, "comment_id", "id");
                        var author = ExtractWebhookAuthor(val);
                        if (!string.IsNullOrWhiteSpace(author.Id))
                        {
                            authorCache.Upsert(entryPageId, author.Id, author.Name, author.Picture, "webhook");
                            logger.LogInformation("Webhook author cached. PageId={PageId} FromId={FromId} Name={Name}", entryPageId, author.Id, author.Name ?? "(no name)");
                        }

                        if (!string.IsNullOrWhiteSpace(commentId)
                            && (!string.IsNullOrWhiteSpace(author.Id) || !string.IsNullOrWhiteSpace(author.Name) || !string.IsNullOrWhiteSpace(author.Picture)))
                        {
                            authorCache.UpsertCommentAuthor(entryPageId, commentId, author.Id, author.Name, author.Picture, "webhook");
                            logger.LogInformation("Webhook comment author cached. PageId={PageId} CommentId={CommentId} FromId={FromId} Name={Name}", entryPageId, commentId, author.Id ?? "(no id)", author.Name ?? "(no name)");
                        }
                    }
                }
            }

            // Extract sender from messaging events
            if (entry.TryGetProperty("messaging", out var messaging) && messaging.ValueKind == JsonValueKind.Array)
            {
                field ??= "messages";
                foreach (var msgEvent in messaging.EnumerateArray())
                {
                    if (!string.IsNullOrWhiteSpace(entryPageId)
                        && msgEvent.TryGetProperty("sender", out var sender)
                        && sender.TryGetProperty("id", out var sndIdEl))
                    {
                        var senderId = sndIdEl.GetString();
                        if (!string.IsNullOrWhiteSpace(senderId) && senderId != entryPageId)
                            authorCache.Upsert(entryPageId, senderId, null, null, "webhook");
                    }
                }
            }
        }
    }

    logger.LogInformation("Meta webhook received. Object={Object}, Field={Field}, PageId={PageId}", obj, field, pageId);
    await realtime.BroadcastAsync(new SocialRealtimeEvent("meta", obj, field, pageId, DateTime.UtcNow, root));

    return Results.Content("EVENT_RECEIVED", "text/plain");
});

// Debug: check webhook author cache state (dev only, no auth)
app.MapGet("/api/social/facebook/webhook/debug", (SocialAuthorCacheService authorCache) =>
    Results.Ok(new { count = authorCache.Count, ok = true }));

app.MapGet("/api/social/realtime/stream", [Authorize] async (HttpContext ctx, SocialRealtimeBroadcaster realtime) =>
{
    ctx.Response.Headers.CacheControl = "no-cache";
    ctx.Response.Headers.Connection = "keep-alive";
    ctx.Response.Headers.ContentType = "text/event-stream";

    var (id, reader) = realtime.Subscribe();
    try
    {
        await ctx.Response.WriteAsync(": connected\n\n", ctx.RequestAborted);
        await ctx.Response.Body.FlushAsync(ctx.RequestAborted);

        await foreach (var evt in reader.ReadAllAsync(ctx.RequestAborted))
        {
            var json = JsonSerializer.Serialize(evt, new JsonSerializerOptions(JsonSerializerDefaults.Web));
            await ctx.Response.WriteAsync($"event: social\n", ctx.RequestAborted);
            await ctx.Response.WriteAsync($"data: {json}\n\n", ctx.RequestAborted);
            await ctx.Response.Body.FlushAsync(ctx.RequestAborted);
        }
    }
    catch (OperationCanceledException)
    {
        // Client disconnected.
    }
    finally
    {
        realtime.Unsubscribe(id);
    }
});

// â”€â”€â”€ KEYWORDS â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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

// â”€â”€â”€ USERS â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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

// â”€â”€â”€ TENANTS â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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

// â”€â”€â”€ FILE UPLOAD â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

app.MapPost("/api/upload", [Authorize] async (HttpRequest request, IFileService fileService) =>
{
    var form = await request.ReadFormAsync();
    var file = form.Files.GetFile("file") ?? form.Files.FirstOrDefault();
    if (file == null || file.Length == 0) return Results.BadRequest(new { message = "No file" });
    var contentType = file.ContentType?.ToLowerInvariant() ?? "";
    var folder = contentType.StartsWith("video/") ? "videos" : "uploads";
    await using var stream = file.OpenReadStream();
    var url = await fileService.SaveFileAsync(stream, file.FileName, folder);
    return Results.Ok(new { url, contentType = file.ContentType, mediaType = folder == "videos" ? "video" : "image" });
}).DisableAntiforgery();

// â”€â”€â”€ MARKETING â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

var marketing = app.MapGroup("/api/marketing").RequireAuthorization();

// Google OAuth â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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

    // Thu há»“i refresh token táº¡i Google trÆ°á»›c khi xÃ³a
    if (!string.IsNullOrEmpty(conn.RefreshToken))
    {
        var revoked = await authService.RevokeTokenAsync(conn.RefreshToken);
        if (!revoked) logger.LogWarning("Google token revocation failed for connection {Id}, proceeding with local delete", id);
    }

    // XÃ³a token khá»i DB trÆ°á»›c khi remove entity (audit trail)
    conn.AccessToken = string.Empty;
    conn.RefreshToken = null;
    conn.IsActive = false;
    await db.SaveChangesAsync();

    db.GoogleConnections.Remove(conn);
    await db.SaveChangesAsync();
    await AuditHelper.LogAsync(db, user, "google.disconnect", "GoogleConnection", id.ToString(), conn.GoogleEmail);
    return Results.NoContent();
});

// GSC â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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

    // Page-level: sync stores date+query+page rows (Query vÃ  Page cÃ¹ng lÃºc). Gom theo Page, khÃ´ng yÃªu cáº§u Query null.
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
            Detail = $"â€œ{d.Query}â€ moved from avg position {d.PreviousAvgPosition:F1} to {d.CurrentAvgPosition:F1} (Î” +{d.PositionWorsenedBy:F1}). Re-check content, intent match, internal links, and snippet.",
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
            Detail = $"â€œ{q.Query}â€: {q.Impressions:N0} impressions, CTR {q.Ctr:P2} vs site {siteCtrBenchmark:P2}. Improve title & meta description for this search intent.",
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

// GSC Indexing â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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
        warnings.Add("Tracked / Indexed á»Ÿ trÃªn = URL Ä‘Ã£ Inspection trong há»‡ thá»‘ng. Sá»‘ sitemap & URL ná»™p (Æ°á»›c tÃ­nh) láº¥y trá»±c tiáº¿p tá»« API Google bÃªn dÆ°á»›i.");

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
        if (lower.Contains("google") || lower.Contains("há»‡ thá»‘ng")
            || (lower.Contains("crawled") && lower.Contains("not indexed"))
            || (lower.Contains("discovered - currently not indexed")))
            return "CÃ¡c há»‡ thá»‘ng cá»§a Google";
        return "Trang web";
    }

    var reasonCounts = await db.GscUrlIndexRecords.AsNoTracking()
        .Where(r => r.GscSiteId == siteId && !r.IsIndexed)
        .GroupBy(r => string.IsNullOrWhiteSpace(r.ReasonLabel) ? "KhÃ´ng xÃ¡c Ä‘á»‹nh" : r.ReasonLabel!)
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
            Reason = string.IsNullOrWhiteSpace(h.ReasonLabel) ? "KhÃ´ng xÃ¡c Ä‘á»‹nh" : h.ReasonLabel!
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
            Validation = "ChÆ°a báº¯t Ä‘áº§u",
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
        if (lower.Contains("404") || lower.Contains("not found") || lower.Contains("khÃ´ng tÃ¬m tháº¥y"))
            return ("CÃ¡c URL tráº£ lá»—i 404 thÆ°á»ng khÃ´ng Ä‘Æ°á»£c láº­p chá»‰ má»¥c hoáº·c khÃ´ng Ä‘Æ°á»£c phÃ¢n phÃ¡t trÃªn Google.", "https://support.google.com/webmasters/answer/7440203");
        if (lower.Contains("redirect") || lower.Contains("chuyá»ƒn hÆ°á»›ng"))
            return ("Trang cÃ³ chuá»—i chuyá»ƒn hÆ°á»›ng hoáº·c redirect khÃ´ng mong muá»‘n cÃ³ thá»ƒ khÃ´ng Ä‘Æ°á»£c láº­p chá»‰ má»¥c Ä‘Ãºng Ã½.", "https://support.google.com/webmasters/answer/7440143");
        if (lower.Contains("robots") || lower.Contains("robot"))
            return ("URL bá»‹ cháº·n bá»Ÿi robots.txt hoáº·c tháº» noindex cÃ³ thá»ƒ khÃ´ng Ä‘Æ°á»£c láº­p chá»‰ má»¥c.", "https://support.google.com/webmasters/answer/7440163");
        if (lower.Contains("crawled") && lower.Contains("not indexed"))
            return ("URL Ä‘Ã£ Ä‘Æ°á»£c thu tháº­p nhÆ°ng Google chá»n chÆ°a láº­p chá»‰ má»¥c â€” thÆ°á»ng cáº§n cáº£i thiá»‡n cháº¥t lÆ°á»£ng hoáº·c tÃ­n hiá»‡u.", "https://support.google.com/webmasters/answer/7440203");
        return ("Theo dá»¯ liá»‡u URL Inspection Ä‘Ã£ lÆ°u trong há»‡ thá»‘ng, cÃ¡c URL nÃ y hiá»‡n khÃ´ng Ä‘Æ°á»£c láº­p chá»‰ má»¥c vá»›i lÃ½ do trÃªn.", "https://support.google.com/webmasters/answer/7440203");
    }

    if (string.IsNullOrWhiteSpace(reason) || reason.Length > 2000)
        return Results.BadRequest(new { message = "Query 'reason' is required (max 2000 characters)." });

    var reasonNorm = reason.Trim();
    var baseq = db.GscUrlIndexRecords.AsNoTracking()
        .Where(r => r.GscSiteId == siteId && !r.IsIndexed &&
                    (string.IsNullOrWhiteSpace(r.ReasonLabel) ? "KhÃ´ng xÃ¡c Ä‘á»‹nh" : r.ReasonLabel!) == reasonNorm);

    var p = Math.Max(1, page ?? 1);
    var ps = Math.Clamp(pageSize ?? 50, 1, 100);
    var totalUrls = await baseq.CountAsync();

    DateTime? firstFromRecords = await baseq
        .Select(r => (DateTime?)r.InspectedAtUtc)
        .OrderBy(x => x)
        .FirstOrDefaultAsync();

    DateTime? firstFromHistory = await db.GscUrlIndexHistories.AsNoTracking()
        .Where(h => h.GscSiteId == siteId && !h.IsIndexed &&
                    (string.IsNullOrWhiteSpace(h.ReasonLabel) ? "KhÃ´ng xÃ¡c Ä‘á»‹nh" : h.ReasonLabel!) == reasonNorm)
        .Select(h => (DateTime?)h.InspectedAtUtc)
        .OrderBy(x => x)
        .FirstOrDefaultAsync();

    DateTime? firstDetected = firstFromRecords is null ? firstFromHistory
        : firstFromHistory is null ? firstFromRecords
        : firstFromRecords.Value < firstFromHistory.Value ? firstFromRecords : firstFromHistory;

    var trendStart = DateTime.UtcNow.Date.AddDays(-89);
    var rawTrend = await db.GscUrlIndexHistories.AsNoTracking()
        .Where(h => h.GscSiteId == siteId && !h.IsIndexed &&
                    (string.IsNullOrWhiteSpace(h.ReasonLabel) ? "KhÃ´ng xÃ¡c Ä‘á»‹nh" : h.ReasonLabel!) == reasonNorm &&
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

// GA4 â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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

    if (tenantId == null) return Results.BadRequest(new { message = "KhÃ´ng xÃ¡c Ä‘á»‹nh Ä‘Æ°á»£c tenant â€” chá»n má»™t property GA4 trÆ°á»›c" });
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

        // 1. Thá»­ láº¥y tenant tá»« propertyId (Æ°u tiÃªn â€” hoáº¡t Ä‘á»™ng ká»ƒ cáº£ khi user.TenantId chÆ°a set)
        if (propertyId.HasValue)
        {
            tenantId = await db.Ga4Properties.IgnoreQueryFilters().AsNoTracking()
                .Where(p => p.Id == propertyId.Value).Select(p => (Guid?)p.TenantId).FirstOrDefaultAsync();
        }

        // 2. Fallback: láº¥y tá»« user record
        if (tenantId == null)
        {
            var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub") ?? "";
            if (!string.IsNullOrEmpty(userId))
                tenantId = await db.Users.IgnoreQueryFilters().AsNoTracking()
                    .Where(u => u.Id == userId).Select(u => u.TenantId).FirstOrDefaultAsync();
        }

        if (tenantId == null) return Results.BadRequest(new { message = "KhÃ´ng xÃ¡c Ä‘á»‹nh Ä‘Æ°á»£c tenant â€” chá»n má»™t property GA4 trÆ°á»›c" });

        var t = await db.Tenants.IgnoreQueryFilters().FirstOrDefaultAsync(x => x.Id == tenantId.Value);
        if (t == null) return Results.BadRequest(new { message = $"KhÃ´ng tÃ¬m tháº¥y tenant {tenantId.Value}" });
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
    var currNewUsers = daily.Sum(d => d.Users); // NewUsers not in DailyDto â€” use property-level query
    var currAvgEngagementRate = daily.Any() ? daily.Average(d => d.EngagementRate) : 0d;
    var changePct = prevSessions > 0 ? ((double)(currSessions - prevSessions) / prevSessions) * 100 : 0;
    var convChangePct = prevConversions > 0 ? ((double)(currConversions - prevConversions) / prevConversions) * 100 : 0;
    var engagedChangePct = prevEngaged > 0 ? ((double)(currEngaged - prevEngaged) / prevEngaged) * 100 : 0;
    var engRateChangePct = prevAvgEngagementRate > 0
        ? ((currAvgEngagementRate - prevAvgEngagementRate) / prevAvgEngagementRate) * 100 : 0;
    var sessionConvRate = currSessions > 0 ? (double)currConversions / currSessions : 0;

    // NewUsers â€” query directly from property-level daily rows (not in Ga4DailyDto)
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

// GA4 Realtime â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

marketing.MapGet("/ga4/realtime/{propertyId:guid}", async (Guid propertyId, ApplicationDbContext db, IGa4Service ga4Service, IGoogleAuthService authService) =>
{
    var prop = await db.Ga4Properties
        .Include(p => p.GoogleConnection)
        .FirstOrDefaultAsync(p => p.Id == propertyId);
    if (prop == null) return Results.NotFound();

    var conn = prop.GoogleConnection;
    if (conn == null) return Results.BadRequest(new { message = "Google connection not found" });

    // LÃ m má»›i token náº¿u háº¿t háº¡n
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

// GA4 Funnel â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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

// REPORT SCHEDULES â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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
            ? (r.RecipientsCount.HasValue ? $"ÄÃ£ gá»­i tá»›i {r.RecipientsCount.Value} ngÆ°á»i nháº­n" : "BÃ¡o cÃ¡o Ä‘Ã£ gá»­i thÃ nh cÃ´ng")
            : (string.IsNullOrWhiteSpace(r.ErrorMessage) ? "Gá»­i bÃ¡o cÃ¡o tháº¥t báº¡i" : r.ErrorMessage!),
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

// ALERTS â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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

// â”€â”€â”€ GSC Brand vs Non-Brand â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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

// â”€â”€â”€ GSC Content Decay â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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

// â”€â”€â”€ GSC Keyword Cannibalization â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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

// â”€â”€â”€ FACEBOOK POST MANAGEMENT â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

social.MapDelete("/facebook/posts/{fbPostId}", async (string fbPostId, string pageAccountId, ClaimsPrincipal user, IUnitOfWork unitOfWork, FacebookApiService fb, ApplicationDbContext db) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    if (!Guid.TryParse(pageAccountId, out var accountGuid)) return Results.BadRequest(new { message = "Invalid pageAccountId" });
    var accounts = await unitOfWork.Repository<SocialAccount>().GetAsync(a => a.UserId == userId && a.Id == accountGuid && a.Platform == 1);
    var account = accounts.FirstOrDefault();
    if (account == null) return Results.NotFound();

    var deleted = await fb.DeleteFbPostAsync(fbPostId, account.AccessToken ?? "");

    static string LastIdPart(string value)
    {
        var trimmed = value.Trim();
        var underscore = trimmed.LastIndexOf('_');
        return underscore >= 0 && underscore < trimmed.Length - 1 ? trimmed[(underscore + 1)..] : trimmed;
    }

    var deletedShortId = LastIdPart(fbPostId);
    var targets = await db.Set<PostTarget>()
        .Where(t => t.SocialAccountId == accountGuid
            && t.PublishedPostId != null
            && (t.PublishedPostId == fbPostId || t.PublishedPostId.EndsWith("_" + deletedShortId)))
        .ToListAsync();
    foreach (var t in targets) { t.Status = (int)PostTargetStatus.Deleted; t.UpdatedAt = DateTime.UtcNow; }
    if (targets.Any()) await db.SaveChangesAsync();

    return deleted ? Results.Ok() : Results.BadRequest(new { message = "KhÃ´ng thá»ƒ xÃ³a bÃ i trÃªn Facebook." });
});

social.MapPost("/facebook/verify-posts", async ([Microsoft.AspNetCore.Mvc.FromBody] VerifyPostsRequest req, ClaimsPrincipal user, IUnitOfWork unitOfWork, FacebookApiService fb, ApplicationDbContext db) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    if (!Guid.TryParse(req.PageAccountId, out var accountGuid)) return Results.BadRequest(new { message = "Invalid pageAccountId" });
    var accounts = await unitOfWork.Repository<SocialAccount>().GetAsync(a => a.UserId == userId && a.Id == accountGuid && a.Platform == 1);
    var account = accounts.FirstOrDefault();
    if (account == null) return Results.NotFound();

    var result = await fb.VerifyFbPostsExistAsync(req.PostIds, account.AccessToken ?? "");
    var missingIds = result.Where(kv => !kv.Value).Select(kv => kv.Key).ToHashSet(StringComparer.OrdinalIgnoreCase);
    if (missingIds.Count > 0)
    {
        static string LastIdPartVerify(string value)
        {
            var trimmed = value.Trim();
            var underscore = trimmed.LastIndexOf('_');
            return underscore >= 0 && underscore < trimmed.Length - 1 ? trimmed[(underscore + 1)..] : trimmed;
        }
        var missingShortIds = missingIds.Select(LastIdPartVerify).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var targets = await db.Set<PostTarget>()
            .Where(t => t.SocialAccountId == accountGuid
                && t.Status == (int)PostTargetStatus.Published
                && t.PublishedPostId != null)
            .ToListAsync();
        foreach (var target in targets.Where(t => missingIds.Contains(t.PublishedPostId!) || missingShortIds.Contains(LastIdPartVerify(t.PublishedPostId!))))
        {
            target.Status = (int)PostTargetStatus.Deleted;
            target.UpdatedAt = DateTime.UtcNow;
        }
        await db.SaveChangesAsync();
    }
    return Results.Ok(result);
});

// â”€â”€â”€ INSTAGRAM MANAGEMENT â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

social.MapGet("/instagram/{accountId}/media", async (string accountId, ClaimsPrincipal user, IUnitOfWork unitOfWork, FacebookApiService fb) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var account = (await unitOfWork.Repository<SocialAccount>().GetAsync(a => a.UserId == userId && a.AccountIdentifier == accountId && a.Platform == 3 && a.IsActive)).FirstOrDefault();
    if (CheckTokenExpired(account, "Instagram") is { } err) return err;
    try
    {
        var media = await fb.GetInstagramMediaAsync(accountId, account.AccessToken ?? "");
        return Results.Ok(media);
    }
    catch (Exception ex)
    {
        return Results.Problem(ex.Message, statusCode: 502);
    }
});

social.MapGet("/instagram/media/{mediaId}/comments", async (string mediaId, string igAccountId, ClaimsPrincipal user, IUnitOfWork unitOfWork, FacebookApiService fb) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var accounts = await unitOfWork.Repository<SocialAccount>().GetAsync(a => a.UserId == userId && a.AccountIdentifier == igAccountId && a.Platform == 3);
    var account = accounts.FirstOrDefault();
    if (CheckTokenExpired(account, "Instagram") is { } err) return err;
    try
    {
        var comments = await fb.GetInstagramMediaCommentsAsync(mediaId, account!.AccessToken ?? "");
        return Results.Ok(comments);
    }
    catch (Exception ex)
    {
        return Results.Problem(ex.Message, statusCode: 502);
    }
});

social.MapDelete("/instagram/media/{mediaId}", async (string mediaId, Guid accountId, ClaimsPrincipal user, IUnitOfWork unitOfWork, FacebookApiService fb, ApplicationDbContext db) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var account = (await unitOfWork.Repository<SocialAccount>().GetAsync(a => a.Id == accountId && a.UserId == userId && a.Platform == 3))
        .FirstOrDefault();
    if (account == null) return Results.NotFound();

    var deleted = await fb.DeleteInstagramMediaAsync(mediaId, account.AccessToken ?? "");
    if (!deleted) return Results.BadRequest(new { message = "Không thể xóa bài viết Instagram." });

    var targets = await db.Set<PostTarget>()
        .Where(t => t.SocialAccountId == accountId && t.PublishedPostId == mediaId)
        .ToListAsync();
    foreach (var target in targets)
    {
        target.Status = (int)PostTargetStatus.Deleted;
        target.UpdatedAt = DateTime.UtcNow;
    }
    if (targets.Count > 0) await db.SaveChangesAsync();

    return Results.Ok(new { id = mediaId, status = (int)PostTargetStatus.Deleted });
});

social.MapPost("/instagram/verify-media", async ([Microsoft.AspNetCore.Mvc.FromBody] VerifyPostsRequest req, ClaimsPrincipal user, IUnitOfWork unitOfWork, FacebookApiService fb, ApplicationDbContext db) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    if (!Guid.TryParse(req.PageAccountId, out var accountGuid)) return Results.BadRequest(new { message = "Invalid accountId" });
    var account = (await unitOfWork.Repository<SocialAccount>().GetAsync(a => a.UserId == userId && a.Id == accountGuid && a.Platform == 3))
        .FirstOrDefault();
    if (account == null) return Results.NotFound();

    var result = await fb.VerifyInstagramMediaExistAsync(req.PostIds, account.AccessToken ?? "");
    var missingIds = result.Where(kv => !kv.Value).Select(kv => kv.Key).ToHashSet(StringComparer.OrdinalIgnoreCase);
    if (missingIds.Count > 0)
    {
        var targets = await db.Set<PostTarget>()
            .Where(t => t.SocialAccountId == accountGuid
                && t.Status == (int)PostTargetStatus.Published
                && t.PublishedPostId != null
                && missingIds.Contains(t.PublishedPostId))
            .ToListAsync();
        foreach (var target in targets)
        {
            target.Status = (int)PostTargetStatus.Deleted;
            target.UpdatedAt = DateTime.UtcNow;
        }
        await db.SaveChangesAsync();
    }
    return Results.Ok(result);
});

social.MapPost("/instagram/comments/{commentId}/reply", async (string commentId, [Microsoft.AspNetCore.Mvc.FromBody] InstagramReplyRequest req, ClaimsPrincipal user, IUnitOfWork unitOfWork, FacebookApiService fb) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var accounts = await unitOfWork.Repository<SocialAccount>().GetAsync(a => a.UserId == userId && a.AccountIdentifier == req.IgAccountId && a.Platform == 3);
    var account = accounts.FirstOrDefault();
    if (account == null) return Results.NotFound();
    var ok = await fb.ReplyToInstagramCommentAsync(commentId, req.Message ?? "", account.AccessToken ?? "");
    return ok ? Results.Ok() : Results.BadRequest(new { message = "Không thể trả lời bình luận Instagram." });
});

// â”€â”€â”€ AUTO-REPLY RULES â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

social.MapGet("/auto-reply-rules", async (ClaimsPrincipal user, ApplicationDbContext db) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var rules = await db.AutoReplyRules
        .Where(r => r.UserId == userId)
        .OrderByDescending(r => r.CreatedAt)
        .Select(r => new
        {
            r.Id, r.Keyword, r.ReplyTemplate, r.Platform,
            pageAccountId = r.PageAccountId.ToString(),
            r.IsActive, r.MatchType, r.TriggerCount,
            createdAtUtc = r.CreatedAt
        })
        .ToListAsync();
    return Results.Ok(rules);
});

social.MapPost("/auto-reply-rules", async (AutoReplyRuleDto dto, ClaimsPrincipal user, ApplicationDbContext db) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    if (userId == null) return Results.Unauthorized();
    if (!Guid.TryParse(dto.PageAccountId, out var accountId)) return Results.BadRequest(new { message = "Invalid pageAccountId" });
    var rule = new AutoReplyRule
    {
        UserId = userId,
        Keyword = dto.Keyword,
        ReplyTemplate = dto.ReplyTemplate,
        Platform = dto.Platform,
        PageAccountId = accountId,
        IsActive = dto.IsActive,
        MatchType = dto.MatchType ?? "contains"
    };
    db.AutoReplyRules.Add(rule);
    await db.SaveChangesAsync();
    return Results.Created($"/api/social/auto-reply-rules/{rule.Id}", new
    {
        rule.Id, rule.Keyword, rule.ReplyTemplate, rule.Platform,
        pageAccountId = rule.PageAccountId.ToString(),
        rule.IsActive, rule.MatchType, rule.TriggerCount,
        createdAtUtc = rule.CreatedAt
    });
});

social.MapPut("/auto-reply-rules/{id:guid}", async (Guid id, AutoReplyRuleDto dto, ClaimsPrincipal user, ApplicationDbContext db) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var rule = await db.AutoReplyRules.FirstOrDefaultAsync(r => r.Id == id && r.UserId == userId);
    if (rule == null) return Results.NotFound();
    rule.Keyword = dto.Keyword;
    rule.ReplyTemplate = dto.ReplyTemplate;
    rule.Platform = dto.Platform;
    if (Guid.TryParse(dto.PageAccountId, out var accountId)) rule.PageAccountId = accountId;
    rule.IsActive = dto.IsActive;
    rule.MatchType = dto.MatchType ?? rule.MatchType;
    rule.UpdatedAt = DateTime.UtcNow;
    await db.SaveChangesAsync();
    return Results.Ok();
});

social.MapDelete("/auto-reply-rules/{id:guid}", async (Guid id, ClaimsPrincipal user, ApplicationDbContext db) =>
{
    var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
    var rule = await db.AutoReplyRules.FirstOrDefaultAsync(r => r.Id == id && r.UserId == userId);
    if (rule == null) return Results.NotFound();
    db.AutoReplyRules.Remove(rule);
    await db.SaveChangesAsync();
    return Results.NoContent();
});

// â”€â”€â”€ MEDIA LIBRARY â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

app.MapGet("/api/media", [Authorize] (IWebHostEnvironment env) =>
{
    var wwwRoot = env.WebRootPath ?? Path.Combine(Directory.GetCurrentDirectory(), "wwwroot");
    var uploadsDir = Path.Combine(wwwRoot, "uploads", "uploads");
    if (!Directory.Exists(uploadsDir)) return Results.Ok(Array.Empty<object>());

    var files = Directory.GetFiles(uploadsDir)
        .Select(f => new FileInfo(f))
        .OrderByDescending(f => f.LastWriteTimeUtc)
        .Select(f =>
        {
            var ext = f.Extension.ToLowerInvariant();
            var type = ext is ".jpg" or ".jpeg" or ".png" or ".gif" or ".webp" or ".svg" ? "image"
                     : ext is ".mp4" or ".mov" or ".avi" or ".webm" ? "video"
                     : "other";
            return new
            {
                name = f.Name,
                url = $"/uploads/uploads/{f.Name}",
                size = f.Length,
                type,
                lastModified = f.LastWriteTimeUtc
            };
        })
        .ToList();
    return Results.Ok(files);
});

app.MapDelete("/api/media", [Authorize] ([Microsoft.AspNetCore.Mvc.FromQuery] string fileUrl, IFileService fileService) =>
{
    var deleted = fileService.DeleteFile(fileUrl);
    return deleted ? Results.NoContent() : Results.NotFound();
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

static class SocialAccountDisconnectHelper
{
    public static async Task<IResult> DisconnectAsync(Guid id, ClaimsPrincipal user, IUnitOfWork unitOfWork)
    {
        var userId = user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub");
        if (string.IsNullOrWhiteSpace(userId)) return Results.Unauthorized();

        var repo = unitOfWork.Repository<SocialAccount>();
        var account = (await repo.GetAsync(a => a.Id == id && a.UserId == userId)).FirstOrDefault();
        if (account == null)
            return Results.NotFound(new { message = "Social account not found." });

        var accountsToDisconnect = new List<SocialAccount> { account };
        if (account.Platform == 1 && !string.IsNullOrWhiteSpace(account.AccessToken))
        {
            var linkedInstagramAccounts = await repo.GetAsync(a =>
                a.UserId == userId &&
                a.Platform == 3 &&
                a.IsActive &&
                a.AccessToken == account.AccessToken);
            accountsToDisconnect.AddRange(linkedInstagramAccounts.Where(a => a.Id != account.Id));
        }

        foreach (var socialAccount in accountsToDisconnect.DistinctBy(a => a.Id))
        {
            socialAccount.IsActive = false;
            socialAccount.AccessToken = null;
            socialAccount.RefreshToken = null;
            socialAccount.TokenExpiredAtUtc = DateTime.UtcNow;
            socialAccount.UpdatedAt = DateTime.UtcNow;
            await repo.UpdateAsync(socialAccount);
        }

        await unitOfWork.CompleteAsync();
        return Results.NoContent();
    }

    public static bool IsInstagramReplyWindowClosed(string? error)
    {
        if (string.IsNullOrWhiteSpace(error)) return false;
        return error.Contains("2534022", StringComparison.OrdinalIgnoreCase)
            || error.Contains("outside of allowed window", StringComparison.OrdinalIgnoreCase)
            || error.Contains("outside the allowed window", StringComparison.OrdinalIgnoreCase)
            || error.Contains("ngoài khoảng thời gian cho phép", StringComparison.OrdinalIgnoreCase);
    }
}

static class ReportCronHelper
{
    /// <summary>
    /// Returns (cronExpression, nextRunUtc) based on frequency settings.
    /// DayOfWeek: 1=Mon â€¦ 7=Sun (ISO). DayOfMonth: 1â€“31. SendHour: 0â€“23 UTC.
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
