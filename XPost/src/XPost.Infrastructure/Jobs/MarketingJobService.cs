using Hangfire;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using XPost.Application.Interfaces;
using XPost.Infrastructure.Persistence;

namespace XPost.Infrastructure.Jobs;

public class MarketingJobService
{
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<MarketingJobService> _logger;

    public MarketingJobService(IServiceScopeFactory scopeFactory, ILogger<MarketingJobService> logger)
    {
        _scopeFactory = scopeFactory;
        _logger = logger;
    }

    [AutomaticRetry(Attempts = 3)]
    [DisableConcurrentExecution(3600)]
    public async Task SyncAllGscMetricsAsync()
    {
        using var scope = _scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        var gscService = scope.ServiceProvider.GetRequiredService<IGscService>();

        var yesterday = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(-1));
        var sites = await db.GscSites.Where(s => s.IsActive).ToListAsync();

        foreach (var site in sites)
        {
            try { await gscService.SyncMetricsAsync(site.Id, yesterday.AddDays(-3), yesterday); }
            catch (Exception ex) { _logger.LogError(ex, "GSC sync failed for site {SiteId}", site.Id); }
        }
    }

    [AutomaticRetry(Attempts = 3)]
    [DisableConcurrentExecution(3600)]
    public async Task SyncAllGa4MetricsAsync()
    {
        using var scope = _scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        var ga4Service = scope.ServiceProvider.GetRequiredService<IGa4Service>();

        var yesterday = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(-1));
        var properties = await db.Ga4Properties.Where(p => p.IsActive).ToListAsync();

        foreach (var prop in properties)
        {
            try { await ga4Service.SyncMetricsAsync(prop.Id, yesterday.AddDays(-90), yesterday, throwOnFailure: false); }
            catch (Exception ex) { _logger.LogError(ex, "GA4 sync failed for property {PropId}", prop.Id); }
        }
    }

    [AutomaticRetry(Attempts = 2)]
    public async Task RefreshExpiredTokensAsync()
    {
        using var scope = _scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        var authService = scope.ServiceProvider.GetRequiredService<IGoogleAuthService>();

        var expiring = await db.GoogleConnections
            .Where(c => c.IsActive && c.RefreshToken != null && c.TokenExpiresAtUtc < DateTime.UtcNow.AddHours(1))
            .ToListAsync();

        foreach (var conn in expiring)
        {
            try
            {
                var result = await authService.RefreshAccessTokenAsync(conn.RefreshToken!);
                if (result.Success)
                {
                    conn.AccessToken = result.AccessToken;
                    conn.TokenExpiresAtUtc = result.ExpiresAtUtc;
                    conn.UpdatedAt = DateTime.UtcNow;
                }
            }
            catch (Exception ex) { _logger.LogError(ex, "Token refresh failed for connection {Id}", conn.Id); }
        }

        await db.SaveChangesAsync();
    }

    [AutomaticRetry(Attempts = 2)]
    [DisableConcurrentExecution(3600)]
    public async Task SendScheduledReportsAsync()
    {
        using var scope = _scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        var reportService = scope.ServiceProvider.GetRequiredService<IReportService>();

        var due = await db.ReportSchedules
            .Where(r => r.IsActive && (r.NextRunAtUtc == null || r.NextRunAtUtc <= DateTime.UtcNow))
            .ToListAsync();

        foreach (var schedule in due)
        {
            try { await reportService.ExecuteScheduledReportAsync(schedule.Id); }
            catch (Exception ex) { _logger.LogError(ex, "Report failed for schedule {Id}", schedule.Id); }
        }
    }

    [AutomaticRetry(Attempts = 2)]
    [DisableConcurrentExecution(1800)]
    public async Task EvaluateAlertsAsync()
    {
        using var scope = _scopeFactory.CreateScope();
        var alertService = scope.ServiceProvider.GetRequiredService<IAlertService>();
        await alertService.EvaluateAllAlertsAsync();
    }

    [AutomaticRetry(Attempts = 2)]
    public async Task RefreshAllGscIndexSnapshotsAsync()
    {
        using var scope = _scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        var gscService = scope.ServiceProvider.GetRequiredService<IGscService>();

        var siteIds = await db.GscUrlIndexRecords.Select(r => r.GscSiteId).Distinct().ToListAsync();
        foreach (var siteId in siteIds)
        {
            try { await gscService.RefreshDailyIndexSnapshotAsync(siteId); }
            catch (Exception ex) { _logger.LogError(ex, "GSC index snapshot failed for site {SiteId}", siteId); }
        }
    }
}
