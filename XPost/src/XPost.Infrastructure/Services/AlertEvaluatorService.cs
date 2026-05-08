using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using XPost.Application.Interfaces;
using XPost.Domain.Entities;
using XPost.Infrastructure.Persistence;

namespace XPost.Infrastructure.Services;

public class AlertEvaluatorService : IAlertService
{
    private readonly ApplicationDbContext _db;
    private readonly IEmailService _emailService;
    private readonly ILogger<AlertEvaluatorService> _logger;

    public AlertEvaluatorService(ApplicationDbContext db, IEmailService emailService, ILogger<AlertEvaluatorService> logger)
    {
        _db = db; _emailService = emailService; _logger = logger;
    }

    public async Task EvaluateAllAlertsAsync()
    {
        var alerts = await _db.Alerts.Where(a => a.IsActive).Select(a => a.Id).ToListAsync();
        foreach (var id in alerts)
        {
            try { await EvaluateAlertAsync(id); }
            catch (Exception ex) { _logger.LogError(ex, "Error evaluating alert {Id}", id); }
        }

        try { await EvaluateMonitoredUrlIndexAlertsAsync(); }
        catch (Exception ex) { _logger.LogError(ex, "Error evaluating monitored URL index alerts"); }
    }

    public async Task EvaluateAlertAsync(Guid alertId)
    {
        var alert = await _db.Alerts.FirstOrDefaultAsync(a => a.Id == alertId && a.IsActive);
        if (alert == null) return;

        var today = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(-1));
        var compareDate = alert.CompareWith == "PREVIOUS_WEEK" ? today.AddDays(-7) : today.AddDays(-1);

        double current = 0, previous = 0;

        if (alert.GscSiteId.HasValue && alert.MetricType is "GSC_INDEX_PCT" or "GSC_INDEXED_COUNT")
        {
            var indexCurrentDate = DateOnly.FromDateTime(DateTime.UtcNow);
            var indexCompareDate = alert.CompareWith == "PREVIOUS_WEEK" ? indexCurrentDate.AddDays(-7) : indexCurrentDate.AddDays(-1);
            current = await GetGscIndexMetricAsync(alert.GscSiteId.Value, indexCurrentDate, alert.MetricType);
            previous = await GetGscIndexMetricAsync(alert.GscSiteId.Value, indexCompareDate, alert.MetricType);
        }
        else if (alert.GscSiteId.HasValue)
        {
            current = await GetGscValueAsync(alert.GscSiteId.Value, today, alert.MetricType);
            previous = await GetGscValueAsync(alert.GscSiteId.Value, compareDate, alert.MetricType);
        }
        else if (alert.Ga4PropertyId.HasValue)
        {
            current = await GetGa4ValueAsync(alert.Ga4PropertyId.Value, today, alert.MetricType);
            previous = await GetGa4ValueAsync(alert.Ga4PropertyId.Value, compareDate, alert.MetricType);
        }

        if (!IsTriggered(alert.Condition, current, previous, alert.Threshold, out var changePct)) return;

        var message = $"{alert.Name}: {alert.MetricType} changed to {current:F1} (was {previous:F1}, {changePct:+0.0;-0.0}%)";
        var trigger = new AlertTrigger
        {
            AlertId = alertId, TenantId = alert.TenantId,
            TriggeredAtUtc = DateTime.UtcNow,
            CurrentValue = current, PreviousValue = previous,
            ChangePercent = changePct, Message = message
        };
        _db.AlertTriggers.Add(trigger);

        try
        {
            await _emailService.SendEmailAsync(alert.NotificationEmail, $"⚠ Alert: {alert.Name}",
                $"<p><strong>{message}</strong></p><p>Check your marketing dashboard for details.</p>", isHtml: true);
            trigger.EmailSent = true;
        }
        catch (Exception ex) { _logger.LogError(ex, "Failed to send alert email"); }

        alert.LastTriggeredAtUtc = DateTime.UtcNow;
        await _db.SaveChangesAsync();
    }

    public async Task EvaluateMonitoredUrlIndexAlertsAsync()
    {
        var records = await _db.GscUrlIndexRecords
            .Include(r => r.GscSite).ThenInclude(s => s.GoogleConnection)
            .Where(r => r.IsMonitored && !r.IsIndexed)
            .ToListAsync();

        foreach (var r in records)
        {
            var hadIndexed = await _db.GscUrlIndexHistories.AnyAsync(h =>
                h.GscSiteId == r.GscSiteId && h.UrlHash == r.UrlHash && h.IsIndexed &&
                h.InspectedAtUtc >= DateTime.UtcNow.AddDays(-45));
            if (!hadIndexed) continue;

            var cooldownOk = r.MonitoredAlertSentAtUtc == null || r.MonitoredAlertSentAtUtc < DateTime.UtcNow.AddHours(-20);
            if (!cooldownOk) continue;

            var email = r.GscSite.GoogleConnection.GoogleEmail;
            var msg = $"Monitored URL is not indexed: {r.InspectionUrl} (property: {r.GscSite.SiteUrl}). Last check: {r.InspectedAtUtc:u}.";
            try
            {
                await _emailService.SendEmailAsync(email, "⚠ Monitored URL lost index status", $"<p><strong>{msg}</strong></p>", isHtml: true);
                r.MonitoredAlertSentAtUtc = DateTime.UtcNow;
                r.UpdatedAt = DateTime.UtcNow;
            }
            catch (Exception ex) { _logger.LogError(ex, "Monitored URL alert email failed for {Url}", r.InspectionUrl); }
        }

        await _db.SaveChangesAsync();
    }

    private async Task<double> GetGscIndexMetricAsync(Guid siteId, DateOnly date, string metric)
    {
        var snap = await _db.GscIndexDailySnapshots.AsNoTracking()
            .FirstOrDefaultAsync(s => s.GscSiteId == siteId && s.SnapshotDate == date);
        if (snap == null)
        {
            if (date == DateOnly.FromDateTime(DateTime.UtcNow))
            {
                var total = await _db.GscUrlIndexRecords.CountAsync(r => r.GscSiteId == siteId);
                var indexed = await _db.GscUrlIndexRecords.CountAsync(r => r.GscSiteId == siteId && r.IsIndexed);
                if (metric == "GSC_INDEX_PCT") return total > 0 ? 100.0 * indexed / total : 0;
                if (metric == "GSC_INDEXED_COUNT") return indexed;
            }
            return 0;
        }

        return metric switch
        {
            "GSC_INDEX_PCT" => snap.TotalTracked > 0 ? 100.0 * snap.IndexedCount / snap.TotalTracked : 0,
            "GSC_INDEXED_COUNT" => snap.IndexedCount,
            _ => 0
        };
    }

    private async Task<double> GetGscValueAsync(Guid siteId, DateOnly date, string metric)
    {
        var q = _db.GscMetrics.Where(m => m.GscSiteId == siteId && m.Date == date);
        return metric switch
        {
            "CLICKS" => (double)await q.SumAsync(m => m.Clicks),
            "IMPRESSIONS" => (double)await q.SumAsync(m => m.Impressions),
            "POSITION" => await q.AnyAsync() ? await q.AverageAsync(m => m.Position) : 0,
            "CTR" => await q.AnyAsync() ? await q.AverageAsync(m => m.Ctr) : 0,
            _ => 0
        };
    }

    private async Task<double> GetGa4ValueAsync(Guid propertyId, DateOnly date, string metric)
    {
        // Property-level daily rows only (exclude per-page / per-source breakdowns).
        var q = _db.Ga4Metrics.Where(m =>
            m.Ga4PropertyId == propertyId && m.Date == date
            && m.PagePath == null && m.SessionSource == null && m.SessionMedium == null
            && m.Country == null && m.DeviceCategory == null && m.SessionDefaultChannelGroup == null && m.EventName == null);
        return metric switch
        {
            "SESSIONS" => (double)await q.SumAsync(m => m.Sessions),
            "USERS" => (double)await q.SumAsync(m => m.Users),
            "PAGEVIEWS" => (double)await q.SumAsync(m => m.PageViews),
            "CONVERSIONS" => (double)await q.SumAsync(m => m.Conversions),
            "ENGAGED_SESSIONS" => (double)await q.SumAsync(m => m.EngagedSessions),
            "ENGAGEMENT_RATE" => await q.AnyAsync() ? await q.AverageAsync(m => m.EngagementRate) : 0,
            "BOUNCE_RATE" => await q.AnyAsync() ? await q.AverageAsync(m => m.BounceRate) : 0,
            _ => 0
        };
    }

    private static bool IsTriggered(string condition, double current, double previous, double threshold, out double changePct)
    {
        changePct = previous != 0 ? ((current - previous) / Math.Abs(previous)) * 100 : 0;
        return condition switch
        {
            "DECREASE_PCT" => changePct < -threshold,
            "INCREASE_PCT" => changePct > threshold,
            "BELOW" => current < threshold,
            "ABOVE" => current > threshold,
            _ => false
        };
    }
}
