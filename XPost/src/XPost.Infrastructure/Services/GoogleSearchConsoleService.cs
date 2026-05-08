using System.Globalization;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using XPost.Application.DTOs.Marketing;
using XPost.Application.Interfaces;
using XPost.Application.Marketing;
using XPost.Domain.Entities;
using XPost.Infrastructure.Persistence;

namespace XPost.Infrastructure.Services;

public class GoogleSearchConsoleService : IGscService
{
    private static readonly TimeZoneInfo GscAnalyticsTimeZone = CreateGscAnalyticsTimeZone();

    private static TimeZoneInfo CreateGscAnalyticsTimeZone()
    {
        try { return TimeZoneInfo.FindSystemTimeZoneById("America/Los_Angeles"); }
        catch { return TimeZoneInfo.Utc; }
    }

    private readonly HttpClient _httpClient;
    private readonly ApplicationDbContext _db;
    private readonly IGoogleAuthService _authService;
    private readonly ILogger<GoogleSearchConsoleService> _logger;

    public GoogleSearchConsoleService(
        HttpClient httpClient, ApplicationDbContext db,
        IGoogleAuthService authService, ILogger<GoogleSearchConsoleService> logger)
    {
        _httpClient = httpClient;
        _db = db;
        _authService = authService;
        _logger = logger;
    }

    private static string NormalizeGscSearchType(string? searchType)
    {
        var t = (searchType ?? "web").Trim().ToLowerInvariant();
        return t is "web" or "image" or "video" or "news" ? t : "web";
    }

    public async Task<List<GscSiteInfo>> ListSitesAsync(string accessToken)
    {
        using var req = new HttpRequestMessage(HttpMethod.Get, "https://searchconsole.googleapis.com/webmasters/v3/sites");
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);

        var response = await _httpClient.SendAsync(req);
        if (!response.IsSuccessStatusCode) return new();

        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        var sites = new List<GscSiteInfo>();

        if (json.TryGetProperty("siteEntry", out var entries))
        {
            foreach (var entry in entries.EnumerateArray())
            {
                sites.Add(new GscSiteInfo(
                    entry.GetProperty("siteUrl").GetString()!,
                    entry.TryGetProperty("siteType", out var t) ? t.GetString()! : "URL_PREFIX",
                    entry.TryGetProperty("permissionLevel", out var p) ? p.GetString()! : "siteUnverifiedUser"
                ));
            }
        }
        return sites;
    }

    public async Task<List<GscDataRow>> GetSearchAnalyticsAsync(
        string accessToken, string siteUrl, DateOnly startDate, DateOnly endDate,
        string[] dimensions, int rowLimit = 1000, string? dataState = null, string type = "web")
    {
        var encodedUrl = Uri.EscapeDataString(siteUrl);
        var body = new Dictionary<string, object?>
        {
            ["startDate"] = startDate.ToString("yyyy-MM-dd"),
            ["endDate"] = endDate.ToString("yyyy-MM-dd"),
            ["dimensions"] = dimensions,
            ["rowLimit"] = rowLimit,
            ["startRow"] = 0,
            ["type"] = type
        };
        if (!string.IsNullOrWhiteSpace(dataState))
            body["dataState"] = dataState;

        using var req = new HttpRequestMessage(
            HttpMethod.Post,
            $"https://searchconsole.googleapis.com/webmasters/v3/sites/{encodedUrl}/searchAnalytics/query");
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
        req.Content = JsonContent.Create(body);

        var response = await _httpClient.SendAsync(req);
        if (!response.IsSuccessStatusCode)
        {
            var err = await response.Content.ReadAsStringAsync();
            _logger.LogWarning("GSC searchAnalytics failed {Status}: {Body}", response.StatusCode, err.Length > 500 ? err[..500] : err);
            return new();
        }

        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        if (!json.TryGetProperty("rows", out var rowsEl)) return new();

        var rows = new List<GscDataRow>();
        foreach (var row in rowsEl.EnumerateArray())
        {
            var keys = row.GetProperty("keys").EnumerateArray().Select(k => k.ValueKind == JsonValueKind.String ? k.GetString() : k.ToString()).ToList();
            DateOnly? date = null;
            int? hour = null;
            string? query = null, page = null, country = null, device = null;

            for (int i = 0; i < dimensions.Length; i++)
            {
                var val = i < keys.Count ? keys[i] : null;
                var dim = dimensions[i].ToLowerInvariant();
                switch (dim)
                {
                    case "date":
                        if (val != null) date = DateOnly.ParseExact(val, "yyyy-MM-dd", CultureInfo.InvariantCulture);
                        break;
                    case "hour":
                        // Hourly + dataState hourly_all: single key is ISO-8601 with offset (see Google Search Central blog 2025/04).
                        if (val != null && DateTimeOffset.TryParse(val, CultureInfo.InvariantCulture, DateTimeStyles.None, out var dto))
                        {
                            var wall = TimeZoneInfo.ConvertTime(dto, GscAnalyticsTimeZone);
                            date = DateOnly.FromDateTime(wall.Date);
                            hour = wall.Hour;
                        }
                        else if (val != null && int.TryParse(val, NumberStyles.Integer, CultureInfo.InvariantCulture, out var hh))
                            hour = hh;
                        break;
                    case "query": query = val; break;
                    case "page": page = val; break;
                    case "country": country = val; break;
                    case "device": device = val; break;
                }
            }

            rows.Add(new GscDataRow(date, query, page, country, device,
                (long)row.GetProperty("clicks").GetDouble(),
                (long)row.GetProperty("impressions").GetDouble(),
                row.GetProperty("ctr").GetDouble(),
                row.GetProperty("position").GetDouble(),
                hour));
        }
        return rows;
    }

    public async Task<GscSummaryDto?> TryGetRolling24HourSummaryAsync(Guid siteId, string searchType = "web", CancellationToken cancellationToken = default)
    {
        var type = NormalizeGscSearchType(searchType);
        var site = await _db.GscSites.AsNoTracking().Include(s => s.GoogleConnection)
            .FirstOrDefaultAsync(s => s.Id == siteId, cancellationToken);
        if (site?.GoogleConnection == null) return null;

        var token = await EnsureValidTokenAsync(site.GoogleConnection);
        if (token == null) return null;

        var tz = GscAnalyticsTimeZone;

        var nowUtc = DateTime.UtcNow;
        var nowPt = TimeZoneInfo.ConvertTimeFromUtc(nowUtc, tz);
        var startPt = nowPt.AddHours(-24);
        var startUtc = TimeZoneInfo.ConvertTimeToUtc(DateTime.SpecifyKind(startPt, DateTimeKind.Unspecified), tz);
        var endUtc = TimeZoneInfo.ConvertTimeToUtc(DateTime.SpecifyKind(nowPt, DateTimeKind.Unspecified), tz);

        var startCal = DateOnly.FromDateTime(startPt.Date);
        var endCal = DateOnly.FromDateTime(nowPt.Date);

        bool InWindow(GscDataRow r)
        {
            if (r.Date is null || r.Hour is null) return false;
            var rowLocal = r.Date.Value.ToDateTime(new TimeOnly(r.Hour.Value, 0));
            var rowUtc = TimeZoneInfo.ConvertTimeToUtc(DateTime.SpecifyKind(rowLocal, DateTimeKind.Unspecified), tz);
            return rowUtc >= startUtc && rowUtc <= endUtc;
        }

        try
        {
            // Dimension name per Google sample: "HOUR"; keys are ISO-8601 offsets when using dataState hourly_all.
            var hourlyTask = GetSearchAnalyticsAsync(token, site.SiteUrl, startCal, endCal, new[] { "HOUR" }, 25000, "hourly_all", type);
            var qTask = GetSearchAnalyticsAsync(token, site.SiteUrl, startCal, endCal, new[] { "HOUR", "query" }, 25000, "hourly_all", type);
            var pTask = GetSearchAnalyticsAsync(token, site.SiteUrl, startCal, endCal, new[] { "HOUR", "page" }, 25000, "hourly_all", type);
            await Task.WhenAll(hourlyTask, qTask, pTask);
            var hourlyRows = await hourlyTask;
            var qRows = await qTask;
            var pRows = await pTask;

            var filteredH = hourlyRows.Where(InWindow).OrderBy(r => r.Date).ThenBy(r => r.Hour).ToList();
            var totalClicks = filteredH.Sum(r => r.Clicks);
            var totalImpr = filteredH.Sum(r => r.Impressions);
            var avgCtr = totalImpr > 0 ? (double)totalClicks / totalImpr : 0;
            var avgPos = totalImpr > 0 ? filteredH.Sum(r => r.Position * r.Impressions) / totalImpr : 0;

            var daily = filteredH.Select(r => new GscDailyDto
            {
                Date = r.Date!.Value,
                Hour = r.Hour,
                Clicks = r.Clicks,
                Impressions = r.Impressions,
                Ctr = r.Ctr,
                Position = r.Position
            }).ToList();

            var topQueries = qRows.Where(InWindow).Where(r => !string.IsNullOrEmpty(r.Query))
                .GroupBy(r => r.Query!)
                .Select(g => new GscMetricDto
                {
                    Date = endCal,
                    Query = g.Key,
                    Clicks = g.Sum(x => x.Clicks),
                    Impressions = g.Sum(x => x.Impressions),
                    Ctr = g.Sum(x => x.Impressions) > 0 ? (double)g.Sum(x => x.Clicks) / g.Sum(x => x.Impressions) : 0,
                    Position = g.Sum(x => x.Impressions) > 0 ? g.Sum(x => x.Position * x.Impressions) / g.Sum(x => x.Impressions) : 0
                })
                .OrderByDescending(x => x.Clicks).Take(20).ToList();

            var topPages = pRows.Where(InWindow).Where(r => !string.IsNullOrEmpty(r.Page))
                .GroupBy(r => r.Page!)
                .Select(g => new GscMetricDto
                {
                    Date = endCal,
                    Page = g.Key,
                    Clicks = g.Sum(x => x.Clicks),
                    Impressions = g.Sum(x => x.Impressions),
                    Ctr = g.Sum(x => x.Impressions) > 0 ? (double)g.Sum(x => x.Clicks) / g.Sum(x => x.Impressions) : 0,
                    Position = g.Sum(x => x.Impressions) > 0 ? g.Sum(x => x.Position * x.Impressions) / g.Sum(x => x.Impressions) : 0
                })
                .OrderByDescending(x => x.Clicks).Take(20).ToList();

            return new GscSummaryDto
            {
                TotalClicks = totalClicks,
                TotalImpressions = totalImpr,
                AvgCtr = avgCtr,
                AvgPosition = avgPos,
                ClicksChangePct = 0,
                Daily = daily,
                TopQueries = topQueries,
                TopPages = topPages,
                QueriesDeclining = new List<GscQueryRankChangeDto>(),
                LowCtrQueries = new List<GscCtrOpportunityDto>(),
                LowCtrPages = new List<GscCtrOpportunityDto>(),
                SeoInsights = new List<GscSeoInsightDto>()
            };
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "GSC rolling 24h summary failed for site {SiteId}", siteId);
            return null;
        }
    }

    public async Task<GscSummaryDto?> TryGetSummaryFromApiAsync(Guid siteId, DateOnly start, DateOnly end, string searchType = "web", CancellationToken cancellationToken = default)
    {
        var type = NormalizeGscSearchType(searchType);
        var site = await _db.GscSites.AsNoTracking()
            .FirstOrDefaultAsync(s => s.Id == siteId, cancellationToken);
        if (site == null) return null;

        var conn = await _db.GoogleConnections.FirstOrDefaultAsync(c => c.Id == site.GoogleConnectionId, cancellationToken);
        if (conn == null) return null;

        var token = await EnsureValidTokenAsync(conn);
        if (token == null) return null;

        try
        {
            var dailyTask = GetSearchAnalyticsAsync(token, site.SiteUrl, start, end, new[] { "date" }, 500, "all", type);
            var qTask = GetSearchAnalyticsAsync(token, site.SiteUrl, start, end, new[] { "query" }, 25000, "all", type);
            var pTask = GetSearchAnalyticsAsync(token, site.SiteUrl, start, end, new[] { "page" }, 25000, "all", type);
            await Task.WhenAll(dailyTask, qTask, pTask);
            var dailyRows = await dailyTask;
            var qRows = await qTask;
            var pRows = await pTask;

            if (dailyRows.Count == 0 && qRows.Count == 0 && pRows.Count == 0)
                return null;

            var daily = dailyRows
                .Where(r => r.Date.HasValue)
                .OrderBy(r => r.Date)
                .Select(r => new GscDailyDto
                {
                    Date = r.Date!.Value,
                    Clicks = r.Clicks,
                    Impressions = r.Impressions,
                    Ctr = r.Ctr,
                    Position = r.Position
                }).ToList();

            var totalImpr = daily.Sum(d => d.Impressions);
            var totalClicks = daily.Sum(d => d.Clicks);
            var avgCtr = totalImpr > 0 ? (double)totalClicks / totalImpr : 0;
            var avgPos = totalImpr > 0 ? daily.Sum(d => d.Position * d.Impressions) / totalImpr : 0;

            var topQueries = qRows
                .Where(r => !string.IsNullOrEmpty(r.Query))
                .GroupBy(r => r.Query!)
                .Select(g => new GscMetricDto
                {
                    Date = end,
                    Query = g.Key,
                    Clicks = g.Sum(x => x.Clicks),
                    Impressions = g.Sum(x => x.Impressions),
                    Ctr = g.Sum(x => x.Impressions) > 0 ? (double)g.Sum(x => x.Clicks) / g.Sum(x => x.Impressions) : 0,
                    Position = g.Sum(x => x.Impressions) > 0 ? g.Sum(x => x.Position * x.Impressions) / g.Sum(x => x.Impressions) : 0
                })
                .OrderByDescending(x => x.Clicks).Take(20).ToList();

            var topPages = pRows
                .Where(r => !string.IsNullOrEmpty(r.Page))
                .GroupBy(r => r.Page!)
                .Select(g => new GscMetricDto
                {
                    Date = end,
                    Page = g.Key,
                    Clicks = g.Sum(x => x.Clicks),
                    Impressions = g.Sum(x => x.Impressions),
                    Ctr = g.Sum(x => x.Impressions) > 0 ? (double)g.Sum(x => x.Clicks) / g.Sum(x => x.Impressions) : 0,
                    Position = g.Sum(x => x.Impressions) > 0 ? g.Sum(x => x.Position * x.Impressions) / g.Sum(x => x.Impressions) : 0
                })
                .OrderByDescending(x => x.Clicks).Take(20).ToList();

            return new GscSummaryDto
            {
                TotalClicks = totalClicks,
                TotalImpressions = totalImpr,
                AvgCtr = avgCtr,
                AvgPosition = avgPos,
                ClicksChangePct = 0,
                Daily = daily,
                TopQueries = topQueries,
                TopPages = topPages,
                SeoInsights = new List<GscSeoInsightDto>(),
                QueriesDeclining = new List<GscQueryRankChangeDto>(),
                LowCtrQueries = new List<GscCtrOpportunityDto>(),
                LowCtrPages = new List<GscCtrOpportunityDto>()
            };
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "GSC API summary (no DB) failed for site {SiteId}", siteId);
            return null;
        }
    }

    public async Task<IReadOnlyList<GscDataRow>> GetSearchAnalyticsForSiteAsync(
        Guid siteId, DateOnly start, DateOnly end, string[] dimensions, int rowLimit = 25000,
        string? dataState = "all", string searchType = "web", CancellationToken cancellationToken = default)
    {
        var type = NormalizeGscSearchType(searchType);
        var site = await _db.GscSites.AsNoTracking()
            .FirstOrDefaultAsync(s => s.Id == siteId, cancellationToken);
        if (site == null) return Array.Empty<GscDataRow>();

        var conn = await _db.GoogleConnections.FirstOrDefaultAsync(c => c.Id == site.GoogleConnectionId, cancellationToken);
        if (conn == null) return Array.Empty<GscDataRow>();

        var token = await EnsureValidTokenAsync(conn);
        if (token == null) return Array.Empty<GscDataRow>();

        try
        {
            return await GetSearchAnalyticsAsync(token, site.SiteUrl, start, end, dimensions, rowLimit, dataState, type);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "GSC GetSearchAnalyticsForSiteAsync failed for site {SiteId}", siteId);
            return Array.Empty<GscDataRow>();
        }
    }

    public async Task SyncSitesAsync(Guid connectionId)
    {
        var connection = await _db.GoogleConnections.FirstOrDefaultAsync(c => c.Id == connectionId);
        if (connection == null) return;

        var token = await EnsureValidTokenAsync(connection);
        if (token == null) return;

        var sites = await ListSitesAsync(token);
        foreach (var info in sites)
        {
            var existing = await _db.GscSites
                .FirstOrDefaultAsync(s => s.GoogleConnectionId == connectionId && s.SiteUrl == info.SiteUrl);

            if (existing == null)
            {
                _db.GscSites.Add(new GscSite
                {
                    GoogleConnectionId = connectionId,
                    TenantId = connection.TenantId,
                    SiteUrl = info.SiteUrl,
                    SiteType = info.SiteType,
                    PermissionLevel = info.PermissionLevel
                });
            }
            else
            {
                existing.SiteType = info.SiteType;
                existing.PermissionLevel = info.PermissionLevel;
                existing.TenantId = connection.TenantId;
                existing.UpdatedAt = DateTime.UtcNow;
            }
        }
        await _db.SaveChangesAsync();
    }

    public async Task SyncMetricsAsync(Guid siteId, DateOnly startDate, DateOnly endDate)
    {
        var site = await _db.GscSites.Include(s => s.GoogleConnection)
            .FirstOrDefaultAsync(s => s.Id == siteId);
        if (site == null) return;

        var token = await EnsureValidTokenAsync(site.GoogleConnection);
        if (token == null) return;

        // Sync daily aggregates (null query/page) for the daily chart
        var dailyRows = await GetSearchAnalyticsAsync(token, site.SiteUrl, startDate, endDate,
            new[] { "date" }, rowLimit: 500, dataState: "all");
        foreach (var row in dailyRows)
        {
            if (!row.Date.HasValue) continue;
            var existing = await _db.GscMetrics.FirstOrDefaultAsync(m =>
                m.GscSiteId == siteId && m.Date == row.Date.Value && m.Query == null && m.Page == null);
            if (existing == null)
                _db.GscMetrics.Add(new GscMetric { GscSiteId = siteId, TenantId = site.TenantId, Date = row.Date.Value, Clicks = row.Clicks, Impressions = row.Impressions, Ctr = row.Ctr, Position = row.Position });
            else
            { existing.Clicks = row.Clicks; existing.Impressions = row.Impressions; existing.Ctr = row.Ctr; existing.Position = row.Position; existing.UpdatedAt = DateTime.UtcNow; }
        }

        // Sync per-query/page detail rows for top queries and top pages tables
        var rows = await GetSearchAnalyticsAsync(token, site.SiteUrl, startDate, endDate,
            new[] { "date", "query", "page" }, rowLimit: 5000, dataState: "all");

        foreach (var row in rows)
        {
            if (!row.Date.HasValue) continue;
            var existing = await _db.GscMetrics.FirstOrDefaultAsync(m =>
                m.GscSiteId == siteId && m.Date == row.Date.Value &&
                m.Query == row.Query && m.Page == row.Page);

            if (existing == null)
            {
                _db.GscMetrics.Add(new GscMetric
                {
                    GscSiteId = siteId, TenantId = site.TenantId,
                    Date = row.Date.Value, Query = row.Query, Page = row.Page,
                    Clicks = row.Clicks, Impressions = row.Impressions,
                    Ctr = row.Ctr, Position = row.Position
                });
            }
            else
            {
                existing.Clicks = row.Clicks; existing.Impressions = row.Impressions;
                existing.Ctr = row.Ctr; existing.Position = row.Position;
                existing.UpdatedAt = DateTime.UtcNow;
            }
        }

        site.LastSyncedAtUtc = DateTime.UtcNow;
        await _db.SaveChangesAsync();
    }

    public async Task<UrlInspectionOutcome> InspectUrlAsync(Guid siteId, string inspectionUrl)
    {
        var site = await _db.GscSites.Include(s => s.GoogleConnection)
            .FirstOrDefaultAsync(s => s.Id == siteId);
        if (site == null)
            return new UrlInspectionOutcome(null, "Không tìm thấy property Search Console (site) trong hệ thống. Hãy chọn đúng site và Sync Data.");

        var token = await EnsureValidTokenAsync(site.GoogleConnection);
        if (token == null)
            return new UrlInspectionOutcome(null, "Không lấy được access token Google (hết hạn hoặc thiếu refresh token). Hãy kết nối lại Google.");

        var requestBody = new { inspectionUrl, siteUrl = site.SiteUrl };
        using var req = new HttpRequestMessage(HttpMethod.Post,
            "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect");
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        req.Content = JsonContent.Create(requestBody);

        var response = await _httpClient.SendAsync(req);
        var raw = await response.Content.ReadAsStringAsync();
        if (!response.IsSuccessStatusCode)
        {
            _logger.LogError("URL Inspection failed {Status}: {Body}", response.StatusCode, raw);
            var googleMsg = TryParseGoogleErrorMessage(raw);
            if (response.StatusCode == System.Net.HttpStatusCode.Forbidden)
                googleMsg ??= "Google trả 403 — URL Inspection cần scope webmasters đầy đủ (Google:SearchConsoleScope = Full) và OAuth consent có .../auth/webmasters.";
            if (response.StatusCode == System.Net.HttpStatusCode.BadRequest)
                googleMsg ??= "Google trả 400 — kiểm tra URL thuộc đúng property (domain/prefix) đang chọn trong dropdown; site trong DB phải trùng property Search Console.";
            return new UrlInspectionOutcome(null, googleMsg ?? $"Google API lỗi {(int)response.StatusCode}: {raw}");
        }

        using var doc = JsonDocument.Parse(raw);
        var json = doc.RootElement;
        if (!TryGetPropertyInsensitive(json, "inspectionResult", out var result))
        {
            if (TryGetPropertyInsensitive(json, "error", out var topErr) &&
                TryGetPropertyInsensitive(topErr, "message", out var msgEl))
                return new UrlInspectionOutcome(null, msgEl.GetString() ?? raw);
            return new UrlInspectionOutcome(null, "Phản hồi Google không có inspectionResult. Kiểm tra URL thuộc đúng property đã chọn.");
        }

        string? inspectionResultLink = null;
        if (result.TryGetProperty("inspectionResultLink", out var linkEl) && linkEl.ValueKind == JsonValueKind.String)
        {
            var s = linkEl.GetString();
            if (!string.IsNullOrWhiteSpace(s)) inspectionResultLink = s.Trim();
        }

        var indexResult = result.TryGetProperty("indexStatusResult", out var idx) ? idx : (JsonElement?)null;
        var coverageState = indexResult?.TryGetProperty("coverageState", out var cs) == true ? cs.GetString() ?? "Unknown" : "Unknown";
        var indexingState = indexResult?.TryGetProperty("indexingState", out var is_) == true ? is_.GetString() ?? "Unknown" : "Unknown";
        var robotsTxtState = indexResult?.TryGetProperty("robotsTxtState", out var rs) == true ? rs.GetString() ?? "Unknown" : "Unknown";
        var pageFetchState = indexResult?.TryGetProperty("pageFetchState", out var pf) == true ? pf.GetString() ?? "Unknown" : "Unknown";
        var lastCrawlTime = indexResult?.TryGetProperty("lastCrawlTime", out var lc) == true ? lc.GetString() : null;
        var isIndexed = coverageState == "Submitted and indexed" || coverageState == "Indexed, not submitted in sitemap";
        var canonicalUrl = indexResult?.TryGetProperty("googleCanonical", out var gc) == true ? gc.GetString() : null;
        var sitemapLastSubmitted = indexResult?.TryGetProperty("sitemap", out var sm) == true
            ? (sm.ValueKind == JsonValueKind.Array && sm.GetArrayLength() > 0 ? sm[0].GetString() : null)
            : null;

        var issues = new List<string>();
        if (result.TryGetProperty("mobileUsabilityResult", out var mob) &&
            mob.TryGetProperty("issues", out var mobIssues))
        {
            foreach (var issue in mobIssues.EnumerateArray())
                if (issue.TryGetProperty("issueType", out var it)) issues.Add(it.GetString() ?? "");
        }

        var (statusLabel, reasonLabel) = GscInspectionLabels.Map(isIndexed, coverageState, indexingState, pageFetchState);
        var urlHash = HashInspectionUrl(inspectionUrl);
        var prevRow = await _db.GscUrlIndexHistories
            .AsNoTracking()
            .Where(h => h.GscSiteId == siteId && h.UrlHash == urlHash)
            .OrderByDescending(h => h.InspectedAtUtc)
            .FirstOrDefaultAsync();
        bool? prevIndexed = prevRow?.IsIndexed;
        DateTime? prevAt = prevRow?.InspectedAtUtc;

        var inspectedAt = DateTime.UtcNow;
        var issuesJson = issues.Count > 0 ? JsonSerializer.Serialize(issues) : null;

        var record = await _db.GscUrlIndexRecords.FirstOrDefaultAsync(r => r.GscSiteId == siteId && r.UrlHash == urlHash);
        if (record == null)
        {
            _db.GscUrlIndexRecords.Add(record = new GscUrlIndexRecord
            {
                GscSiteId = siteId,
                TenantId = site.TenantId,
                UrlHash = urlHash,
                InspectionUrl = inspectionUrl,
                CoverageState = coverageState,
                IndexingState = indexingState,
                PageFetchState = pageFetchState,
                RobotsTxtState = robotsTxtState,
                IsIndexed = isIndexed,
                LastCrawlTime = lastCrawlTime,
                CanonicalUrl = canonicalUrl,
                MobileIssuesJson = issuesJson,
                StatusLabel = statusLabel,
                ReasonLabel = reasonLabel,
                InspectedAtUtc = inspectedAt
            });
        }
        else
        {
            record.InspectionUrl = inspectionUrl;
            record.CoverageState = coverageState;
            record.IndexingState = indexingState;
            record.PageFetchState = pageFetchState;
            record.RobotsTxtState = robotsTxtState;
            record.IsIndexed = isIndexed;
            record.LastCrawlTime = lastCrawlTime;
            record.CanonicalUrl = canonicalUrl;
            record.MobileIssuesJson = issuesJson;
            record.StatusLabel = statusLabel;
            record.ReasonLabel = reasonLabel;
            record.InspectedAtUtc = inspectedAt;
            record.UpdatedAt = inspectedAt;
            if (isIndexed)
                record.MonitoredAlertSentAtUtc = null;
        }

        _db.GscUrlIndexHistories.Add(new GscUrlIndexHistory
        {
            GscSiteId = siteId,
            TenantId = site.TenantId,
            UrlHash = urlHash,
            InspectionUrl = inspectionUrl,
            IsIndexed = isIndexed,
            StatusLabel = statusLabel,
            ReasonLabel = reasonLabel,
            CoverageState = coverageState,
            IndexingState = indexingState,
            PageFetchState = pageFetchState,
            InspectedAtUtc = inspectedAt
        });

        await _db.SaveChangesAsync();
        await RefreshDailyIndexSnapshotAsync(siteId);

        return new UrlInspectionOutcome(new UrlInspectionResult(inspectionUrl, coverageState, indexingState, robotsTxtState,
            pageFetchState, lastCrawlTime, isIndexed, canonicalUrl, sitemapLastSubmitted, issues,
            statusLabel, reasonLabel, prevIndexed, prevAt, inspectionResultLink), null);
    }

    public async Task<GscBulkInspectSummary> InspectUrlsBulkAsync(Guid siteId, IReadOnlyList<string> urls, int delayMsBetweenCalls, CancellationToken cancellationToken = default)
    {
        var distinct = urls.Where(u => !string.IsNullOrWhiteSpace(u)).Select(u => u.Trim()).Distinct(StringComparer.OrdinalIgnoreCase).Take(100).ToList();
        var results = new List<GscBulkInspectItemResult>(distinct.Count);
        for (var i = 0; i < distinct.Count; i++)
        {
            cancellationToken.ThrowIfCancellationRequested();
            var url = distinct[i];
            var outcome = await InspectUrlAsync(siteId, url);
            if (outcome.Result != null)
                results.Add(new GscBulkInspectItemResult(url, true, outcome.Result, null));
            else
                results.Add(new GscBulkInspectItemResult(url, false, null, outcome.ErrorMessage));
            if (delayMsBetweenCalls > 0 && i < distinct.Count - 1)
                await Task.Delay(delayMsBetweenCalls, cancellationToken);
        }

        return new GscBulkInspectSummary(distinct.Count, results.Count(r => r.Ok), results.Count(r => !r.Ok), results);
    }

    public async Task RefreshDailyIndexSnapshotAsync(Guid siteId, CancellationToken cancellationToken = default)
    {
        var site = await _db.GscSites.AsNoTracking().FirstOrDefaultAsync(s => s.Id == siteId, cancellationToken);
        if (site == null) return;

        var day = DateOnly.FromDateTime(DateTime.UtcNow);
        var total = await _db.GscUrlIndexRecords.CountAsync(r => r.GscSiteId == siteId, cancellationToken);
        var indexed = await _db.GscUrlIndexRecords.CountAsync(r => r.GscSiteId == siteId && r.IsIndexed, cancellationToken);
        var notIndexed = total - indexed;

        var snap = await _db.GscIndexDailySnapshots.FirstOrDefaultAsync(s => s.GscSiteId == siteId && s.SnapshotDate == day, cancellationToken);
        if (snap == null)
        {
            _db.GscIndexDailySnapshots.Add(new GscIndexDailySnapshot
            {
                GscSiteId = siteId,
                TenantId = site.TenantId,
                SnapshotDate = day,
                IndexedCount = indexed,
                NotIndexedCount = notIndexed,
                TotalTracked = total
            });
        }
        else
        {
            snap.IndexedCount = indexed;
            snap.NotIndexedCount = notIndexed;
            snap.TotalTracked = total;
            snap.UpdatedAt = DateTime.UtcNow;
        }

        await _db.SaveChangesAsync(cancellationToken);
    }

    private static string HashInspectionUrl(string url)
    {
        var norm = url.Trim().ToLowerInvariant();
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(norm));
        return Convert.ToHexString(bytes).ToLowerInvariant();
    }

    private static string? TryParseGoogleErrorMessage(string raw)
    {
        try
        {
            using var doc = JsonDocument.Parse(raw);
            var root = doc.RootElement;
            if (TryGetPropertyInsensitive(root, "error", out var err))
            {
                if (TryGetPropertyInsensitive(err, "message", out var m)) return m.GetString();
                if (err.ValueKind == JsonValueKind.String) return err.GetString();
            }
        }
        catch { /* ignore */ }
        return null;
    }

    private static bool TryGetPropertyInsensitive(JsonElement el, string name, out JsonElement value)
    {
        foreach (var p in el.EnumerateObject())
        {
            if (string.Equals(p.Name, name, StringComparison.OrdinalIgnoreCase))
            {
                value = p.Value;
                return true;
            }
        }
        value = default;
        return false;
    }

    /// <summary>GSC sitemap JSON uses numeric longs for errors, warnings, and submitted counts; some clients stringify them.</summary>
    private static bool TryReadLongElement(JsonElement el, out long value)
    {
        value = 0;
        return el.ValueKind switch
        {
            JsonValueKind.Number => el.TryGetInt64(out value),
            JsonValueKind.String => long.TryParse(el.GetString(), out value),
            _ => false
        };
    }

    private static bool TryReadLongProperty(JsonElement parent, string name, out long value)
    {
        value = 0;
        return parent.TryGetProperty(name, out var el) && TryReadLongElement(el, out value);
    }

    public async Task<List<SitemapInfo>> ListSitemapsAsync(Guid siteId)
    {
        var site = await _db.GscSites.Include(s => s.GoogleConnection)
            .FirstOrDefaultAsync(s => s.Id == siteId);
        if (site == null) return new();

        var token = await EnsureValidTokenAsync(site.GoogleConnection);
        if (token == null) return new();

        var encodedUrl = Uri.EscapeDataString(site.SiteUrl);
        using var req = new HttpRequestMessage(HttpMethod.Get,
            $"https://searchconsole.googleapis.com/webmasters/v3/sites/{encodedUrl}/sitemaps");
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);

        var response = await _httpClient.SendAsync(req);
        if (!response.IsSuccessStatusCode)
        {
            var errBody = await response.Content.ReadAsStringAsync();
            _logger.LogError("ListSitemaps failed {Status}: {Body}", response.StatusCode, errBody);
            return new();
        }

        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        var sitemaps = new List<SitemapInfo>();
        if (!json.TryGetProperty("sitemap", out var entries)) return sitemaps;

        foreach (var entry in entries.EnumerateArray())
        {
            var path = entry.TryGetProperty("path", out var p) ? p.GetString() ?? "" : "";
            var type = entry.TryGetProperty("type", out var t) ? t.GetString() ?? "" : "";
            var lastSubmitted = entry.TryGetProperty("lastSubmitted", out var ls) ? ls.GetString() : null;
            var lastDownloaded = entry.TryGetProperty("lastDownloaded", out var ld) ? ld.GetString() : null;
            var isSitemapsIndex = entry.TryGetProperty("isSitemapsIndex", out var si) && si.GetBoolean();
            int? pageCount = null;
            if (entry.TryGetProperty("contents", out var contents))
            {
                foreach (var c in contents.EnumerateArray())
                {
                    if (c.TryGetProperty("type", out var ct) && ct.GetString() == "web" &&
                        c.TryGetProperty("submitted", out var sub) && TryReadLongElement(sub, out var pc))
                        pageCount = (int)pc;
                }
            }
            string? warnings = TryReadLongProperty(entry, "warnings", out var wv) ? wv.ToString() : null;
            string? errors = TryReadLongProperty(entry, "errors", out var ev) ? ev.ToString() : null;
            sitemaps.Add(new SitemapInfo(path, type, lastSubmitted, lastDownloaded, isSitemapsIndex, pageCount, warnings, errors));
        }
        return sitemaps;
    }

    public async Task<(bool Ok, string? Error)> SubmitSitemapAsync(Guid siteId, string sitemapUrl)
    {
        var site = await _db.GscSites.Include(s => s.GoogleConnection)
            .FirstOrDefaultAsync(s => s.Id == siteId);
        if (site == null) return (false, "Site not found");

        var token = await EnsureValidTokenAsync(site.GoogleConnection);
        if (token == null) return (false, "Google token unavailable — reconnect Google");

        var encodedSite = Uri.EscapeDataString(site.SiteUrl);
        var encodedSitemap = Uri.EscapeDataString(sitemapUrl);
        using var req = new HttpRequestMessage(HttpMethod.Put,
            $"https://searchconsole.googleapis.com/webmasters/v3/sites/{encodedSite}/sitemaps/{encodedSitemap}");
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);

        var response = await _httpClient.SendAsync(req);
        var errBody = await response.Content.ReadAsStringAsync();
        if (!response.IsSuccessStatusCode)
        {
            _logger.LogError("SubmitSitemap failed {Status}: {Body}", response.StatusCode, errBody);
            var msg = TryParseGoogleErrorMessage(errBody) ?? errBody;
            if (response.StatusCode == System.Net.HttpStatusCode.Forbidden)
                msg = "403 — Gửi sitemap cần scope webmasters đầy đủ (SearchConsoleScope = Full) và kết nối lại Google.";
            return (false, msg);
        }
        return (true, null);
    }

    public async Task<bool> DeleteSitemapAsync(Guid siteId, string sitemapUrl)
    {
        var site = await _db.GscSites.Include(s => s.GoogleConnection)
            .FirstOrDefaultAsync(s => s.Id == siteId);
        if (site == null) return false;

        var token = await EnsureValidTokenAsync(site.GoogleConnection);
        if (token == null) return false;

        var encodedSite = Uri.EscapeDataString(site.SiteUrl);
        var encodedSitemap = Uri.EscapeDataString(sitemapUrl);
        using var req = new HttpRequestMessage(HttpMethod.Delete,
            $"https://searchconsole.googleapis.com/webmasters/v3/sites/{encodedSite}/sitemaps/{encodedSitemap}");
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);

        var response = await _httpClient.SendAsync(req);
        if (!response.IsSuccessStatusCode)
        {
            var errBody = await response.Content.ReadAsStringAsync();
            _logger.LogError("DeleteSitemap failed {Status}: {Body}", response.StatusCode, errBody);
        }
        return response.IsSuccessStatusCode;
    }

    private async Task<string?> EnsureValidTokenAsync(GoogleConnection connection)
    {
        if (DateTime.UtcNow < connection.TokenExpiresAtUtc.AddMinutes(-5))
            return connection.AccessToken;

        if (string.IsNullOrEmpty(connection.RefreshToken))
        {
            _logger.LogWarning("No refresh token for connection {Id}", connection.Id);
            return null;
        }

        var result = await _authService.RefreshAccessTokenAsync(connection.RefreshToken);
        if (!result.Success) { _logger.LogError("Token refresh failed: {Error}", result.Error); return null; }

        connection.AccessToken = result.AccessToken;
        connection.TokenExpiresAtUtc = result.ExpiresAtUtc;
        connection.UpdatedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync();
        return result.AccessToken;
    }
}
