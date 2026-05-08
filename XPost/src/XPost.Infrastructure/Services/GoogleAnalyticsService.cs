using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using XPost.Application.DTOs.Marketing;
using XPost.Application.Interfaces;
using XPost.Domain.Entities;
using XPost.Infrastructure.Persistence;

namespace XPost.Infrastructure.Services;

public class GoogleAnalyticsService : IGa4Service
{
    private readonly HttpClient _httpClient;
    private readonly ApplicationDbContext _db;
    private readonly IGoogleAuthService _authService;
    private readonly ILogger<GoogleAnalyticsService> _logger;

    public GoogleAnalyticsService(
        HttpClient httpClient, ApplicationDbContext db,
        IGoogleAuthService authService, ILogger<GoogleAnalyticsService> logger)
    {
        _httpClient = httpClient; _db = db; _authService = authService; _logger = logger;
    }

    public async Task<List<Ga4PropertyInfo>> ListPropertiesAsync(string accessToken)
    {
        using var req = new HttpRequestMessage(HttpMethod.Get,
            "https://analyticsadmin.googleapis.com/v1alpha/accountSummaries");
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);

        var response = await _httpClient.SendAsync(req);
        if (!response.IsSuccessStatusCode) return new();

        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        var result = new List<Ga4PropertyInfo>();

        if (!json.TryGetProperty("accountSummaries", out var accounts)) return result;

        foreach (var account in accounts.EnumerateArray())
        {
            var accountId = account.GetProperty("account").GetString()!.Replace("accounts/", "");
            var accountName = account.GetProperty("displayName").GetString()!;

            if (!account.TryGetProperty("propertySummaries", out var props)) continue;
            foreach (var prop in props.EnumerateArray())
            {
                result.Add(new Ga4PropertyInfo(
                    prop.GetProperty("property").GetString()!.Replace("properties/", ""),
                    prop.GetProperty("displayName").GetString()!,
                    accountId, accountName));
            }
        }
        return result;
    }

    public async Task<List<Ga4DataRow>> RunReportAsync(
        string accessToken, string propertyId,
        DateOnly startDate, DateOnly endDate,
        string[] dimensions, string[] metrics, int limit = 1000, bool throwOnFailure = false)
    {
        var requestBody = new
        {
            dateRanges = new[] { new { startDate = startDate.ToString("yyyy-MM-dd"), endDate = endDate.ToString("yyyy-MM-dd") } },
            dimensions = dimensions.Select(d => new { name = d }).ToArray(),
            metrics = metrics.Select(m => new { name = m }).ToArray(),
            limit
        };

        using var req = new HttpRequestMessage(HttpMethod.Post,
            $"https://analyticsdata.googleapis.com/v1beta/properties/{propertyId}:runReport");
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
        req.Content = JsonContent.Create(requestBody);

        var response = await _httpClient.SendAsync(req);
        if (!response.IsSuccessStatusCode)
        {
            var errBody = await response.Content.ReadAsStringAsync();
            _logger.LogError("GA4 RunReport failed {Status} for property {Id}: {Body}", response.StatusCode, propertyId, errBody);
            if (throwOnFailure)
            {
                var code = response.StatusCode switch
                {
                    HttpStatusCode.TooManyRequests => "RATE_LIMIT",
                    HttpStatusCode.BadRequest => "GA4_INVALID_REQUEST",
                    _ => "GA4_API_ERROR"
                };
                var msg = errBody.Length > 800 ? errBody[..800] + "…" : errBody;
                throw new Ga4SyncException(code, $"GA4 API {(int)response.StatusCode}: {msg}");
            }
            return new();
        }

        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        if (!json.TryGetProperty("rows", out var rowsEl))
        {
            _logger.LogInformation("GA4 RunReport returned no rows for property {Id} dims={Dims}", propertyId, string.Join(",", dimensions));
            return new();
        }

        var dimHeaders = json.GetProperty("dimensionHeaders").EnumerateArray()
            .Select(h => h.GetProperty("name").GetString()).ToList();
        var metHeaders = json.GetProperty("metricHeaders").EnumerateArray()
            .Select(h => h.GetProperty("name").GetString()).ToList();

        var rows = new List<Ga4DataRow>();
        foreach (var row in rowsEl.EnumerateArray())
        {
            var dims = row.GetProperty("dimensionValues").EnumerateArray()
                .Select(d => d.GetProperty("value").GetString()).ToList();
            var mets = row.GetProperty("metricValues").EnumerateArray()
                .Select(m => m.GetProperty("value").GetString()).ToList();

            DateOnly? date = null;
            string? pagePath = null, country = null, device = null, source = null, medium = null, channelGroup = null, eventName = null, city = null, campaign = null;
            for (var i = 0; i < dimHeaders.Count; i++)
            {
                var val = i < dims.Count ? dims[i] : null;
                var dname = dimHeaders[i] ?? "";
                if (string.Equals(dname, "date", StringComparison.OrdinalIgnoreCase) && val != null)
                    date = DateOnly.ParseExact(val, "yyyyMMdd", CultureInfo.InvariantCulture);
                else if (string.Equals(dname, "pagePath", StringComparison.OrdinalIgnoreCase)) pagePath = val;
                else if (string.Equals(dname, "country", StringComparison.OrdinalIgnoreCase)) country = val;
                else if (string.Equals(dname, "deviceCategory", StringComparison.OrdinalIgnoreCase)) device = val;
                else if (string.Equals(dname, "sessionSource", StringComparison.OrdinalIgnoreCase)) source = val;
                else if (string.Equals(dname, "sessionMedium", StringComparison.OrdinalIgnoreCase)) medium = val;
                else if (string.Equals(dname, "sessionDefaultChannelGroup", StringComparison.OrdinalIgnoreCase)) channelGroup = val;
                else if (string.Equals(dname, "eventName", StringComparison.OrdinalIgnoreCase)) eventName = val;
                else if (string.Equals(dname, "city", StringComparison.OrdinalIgnoreCase)) city = val;
                else if (string.Equals(dname, "sessionCampaignName", StringComparison.OrdinalIgnoreCase)) campaign = val;
            }

            long MetLong(params string[] names) => ParseMetricLong(mets, metHeaders, names);
            double MetDouble(params string[] names) => ParseMetricDouble(mets, metHeaders, names);

            rows.Add(new Ga4DataRow(date, pagePath, country, device, source, medium, channelGroup, eventName, city, campaign,
                MetLong("sessions"), MetLong("totalUsers"), MetLong("newUsers"), MetLong("screenPageViews"),
                MetDouble("bounceRate"), MetDouble("averageSessionDuration"),
                MetLong("keyEvents", "conversions"),
                MetLong("engagedSessions"),
                MetDouble("engagementRate"),
                MetLong("eventCount")));
        }
        return rows;
    }

    public async Task SyncPropertiesAsync(Guid connectionId)
    {
        var connection = await _db.GoogleConnections.FirstOrDefaultAsync(c => c.Id == connectionId);
        if (connection == null) return;

        var token = await EnsureValidTokenAsync(connection);
        if (token == null) return;

        var props = await ListPropertiesAsync(token);
        foreach (var info in props)
        {
            var existing = await _db.Ga4Properties
                .FirstOrDefaultAsync(p => p.GoogleConnectionId == connectionId && p.PropertyId == info.PropertyId);

            if (existing == null)
            {
                _db.Ga4Properties.Add(new Ga4Property
                {
                    GoogleConnectionId = connectionId, TenantId = connection.TenantId,
                    PropertyId = info.PropertyId, PropertyName = info.PropertyName,
                    AccountId = info.AccountId, AccountName = info.AccountName
                });
            }
            else
            {
                existing.PropertyName = info.PropertyName;
                existing.AccountName = info.AccountName;
                existing.TenantId = connection.TenantId;
                existing.UpdatedAt = DateTime.UtcNow;
            }
        }
        await _db.SaveChangesAsync();
    }

    public async Task SyncMetricsAsync(Guid propertyId, DateOnly startDate, DateOnly endDate, bool throwOnFailure = true)
    {
        var property = await _db.Ga4Properties.Include(p => p.GoogleConnection)
            .FirstOrDefaultAsync(p => p.Id == propertyId);
        if (property == null) return;

        var syncAcq = true;
        var syncEng = true;
        var syncEv = true;
        if (property.TenantId.HasValue)
        {
            var tenant = await _db.Tenants.AsNoTracking()
                .FirstOrDefaultAsync(t => t.Id == property.TenantId.Value);
            if (tenant != null)
            {
                syncAcq = tenant.Ga4SyncModuleAcquisition;
                syncEng = tenant.Ga4SyncModuleEngagement;
                syncEv = tenant.Ga4SyncModuleEvents;
            }
        }

        if (!syncAcq && !syncEng && !syncEv)
        {
            _logger.LogInformation("GA4 sync skipped for property {PropertyId}: all tenant modules disabled", propertyId);
            return;
        }

        async Task RecordFailureAsync(string message)
        {
            var m = message.Length > 2000 ? message[..2000] : message;
            property.LastSyncErrorMessage = m;
            property.LastSyncErrorAtUtc = DateTime.UtcNow;
            try { await _db.SaveChangesAsync(); }
            catch { /* ignore secondary persistence failure */ }
        }

        try
        {
            var token = await EnsureValidTokenAsync(property.GoogleConnection);
            if (token == null)
            {
                await RecordFailureAsync("Google access token unavailable. Reconnect your Google account.");
                if (throwOnFailure)
                    throw new Ga4SyncException("NO_TOKEN", "Google access token unavailable. Reconnect your Google account.");
                return;
            }

            // Keep `keyEvents` out of property-wide bundles (separate runReport below).
            var allMetricsBase = new[] { "sessions", "totalUsers", "newUsers", "screenPageViews", "bounceRate", "averageSessionDuration" };
            var allMetricsWithEng = new[] { "sessions", "totalUsers", "newUsers", "screenPageViews", "bounceRate", "averageSessionDuration", "engagedSessions", "engagementRate" };

            if (syncAcq || syncEng)
            {
                string[] propertyDailyMetrics;
                if (syncAcq && syncEng)
                    propertyDailyMetrics = allMetricsWithEng;
                else if (syncAcq)
                    propertyDailyMetrics = allMetricsBase;
                else
                    propertyDailyMetrics = new[] { "engagedSessions", "engagementRate" };

                var dailyRows = await RunReportAsync(token, property.PropertyId, startDate, endDate,
                    new[] { "date" }, propertyDailyMetrics, limit: 500, throwOnFailure: true);
                foreach (var row in dailyRows)
                {
                    if (!row.Date.HasValue) continue;
                    var existing = await _db.Ga4Metrics.FirstOrDefaultAsync(m =>
                        m.Ga4PropertyId == propertyId && m.Date == row.Date.Value
                        && m.PagePath == null && m.SessionSource == null && m.SessionMedium == null
                        && m.Country == null && m.DeviceCategory == null && m.SessionDefaultChannelGroup == null && m.EventName == null);
                    if (existing == null)
                    {
                        if (syncAcq)
                        {
                            _db.Ga4Metrics.Add(new Ga4Metric
                            {
                                Ga4PropertyId = propertyId, TenantId = property.TenantId, Date = row.Date.Value,
                                Sessions = row.Sessions, Users = row.Users, NewUsers = row.NewUsers, PageViews = row.PageViews,
                                BounceRate = row.BounceRate, AvgSessionDuration = row.AvgSessionDuration,
                                EngagedSessions = syncEng ? row.EngagedSessions : 0,
                                EngagementRate = syncEng ? row.EngagementRate : 0,
                                Conversions = 0
                            });
                        }
                        else
                        {
                            _db.Ga4Metrics.Add(new Ga4Metric
                            {
                                Ga4PropertyId = propertyId, TenantId = property.TenantId, Date = row.Date.Value,
                                EngagedSessions = row.EngagedSessions, EngagementRate = row.EngagementRate, Conversions = 0
                            });
                        }
                    }
                    else
                    {
                        if (syncAcq)
                        {
                            existing.Sessions = row.Sessions;
                            existing.Users = row.Users;
                            existing.NewUsers = row.NewUsers;
                            existing.PageViews = row.PageViews;
                            existing.BounceRate = row.BounceRate;
                            existing.AvgSessionDuration = row.AvgSessionDuration;
                        }
                        if (syncEng)
                        {
                            existing.EngagedSessions = row.EngagedSessions;
                            existing.EngagementRate = row.EngagementRate;
                        }
                        existing.UpdatedAt = DateTime.UtcNow;
                    }
                }
            }

            var allMetrics = allMetricsBase;

            if (syncAcq)
            {
                var keyDaily = await RunReportAsync(token, property.PropertyId, startDate, endDate,
                    new[] { "date" }, new[] { "keyEvents" }, limit: 500, throwOnFailure: true);
                foreach (var row in keyDaily)
                {
                    if (!row.Date.HasValue) continue;
                    var existing = await _db.Ga4Metrics.FirstOrDefaultAsync(m =>
                        m.Ga4PropertyId == propertyId && m.Date == row.Date.Value
                        && m.PagePath == null && m.SessionSource == null && m.SessionMedium == null
                        && m.Country == null && m.DeviceCategory == null && m.SessionDefaultChannelGroup == null && m.EventName == null);
                    if (existing != null)
                    {
                        existing.Conversions = row.Conversions;
                        existing.UpdatedAt = DateTime.UtcNow;
                    }
                }

                var rows = await RunReportAsync(token, property.PropertyId, startDate, endDate,
                    new[] { "date", "pagePath" }, allMetrics, limit: 5000, throwOnFailure: true);

                foreach (var row in rows)
                {
                    if (!row.Date.HasValue) continue;
                    var existing = await _db.Ga4Metrics.FirstOrDefaultAsync(m =>
                        m.Ga4PropertyId == propertyId && m.Date == row.Date.Value && m.PagePath == row.PagePath && m.EventName == null);

                    if (existing == null)
                    {
                        _db.Ga4Metrics.Add(new Ga4Metric
                        {
                            Ga4PropertyId = propertyId, TenantId = property.TenantId,
                            Date = row.Date.Value, PagePath = row.PagePath,
                            Sessions = row.Sessions, Users = row.Users, NewUsers = row.NewUsers,
                            PageViews = row.PageViews, BounceRate = row.BounceRate,
                            AvgSessionDuration = row.AvgSessionDuration,
                            EngagedSessions = 0, EngagementRate = 0, Conversions = 0
                        });
                    }
                    else
                    {
                        existing.Sessions = row.Sessions; existing.Users = row.Users;
                        existing.NewUsers = row.NewUsers; existing.PageViews = row.PageViews;
                        existing.BounceRate = row.BounceRate; existing.AvgSessionDuration = row.AvgSessionDuration;
                        existing.UpdatedAt = DateTime.UtcNow;
                    }
                }

                var keyPages = await RunReportAsync(token, property.PropertyId, startDate, endDate,
                    new[] { "date", "pagePath" }, new[] { "keyEvents" }, limit: 5000, throwOnFailure: true);
                foreach (var row in keyPages)
                {
                    if (!row.Date.HasValue) continue;
                    var existing = await _db.Ga4Metrics.FirstOrDefaultAsync(m =>
                        m.Ga4PropertyId == propertyId && m.Date == row.Date.Value && m.PagePath == row.PagePath && m.EventName == null);
                    if (existing != null)
                    {
                        existing.Conversions = row.Conversions;
                        existing.UpdatedAt = DateTime.UtcNow;
                    }
                }

                var sourceSessionRows = await RunReportAsync(token, property.PropertyId, startDate, endDate,
                    new[] { "date", "sessionSource", "sessionMedium" },
                    new[] { "sessions" }, limit: 1000, throwOnFailure: true);
                foreach (var row in sourceSessionRows)
                {
                    if (!row.Date.HasValue) continue;
                    var existing = await _db.Ga4Metrics.FirstOrDefaultAsync(m =>
                        m.Ga4PropertyId == propertyId && m.Date == row.Date.Value &&
                        m.SessionSource == row.SessionSource && m.SessionMedium == row.SessionMedium && m.PagePath == null
                        && m.Country == null && m.DeviceCategory == null && m.SessionDefaultChannelGroup == null && m.EventName == null);
                    if (existing == null)
                    {
                        _db.Ga4Metrics.Add(new Ga4Metric
                        {
                            Ga4PropertyId = propertyId,
                            TenantId = property.TenantId,
                            Date = row.Date.Value,
                            SessionSource = row.SessionSource,
                            SessionMedium = row.SessionMedium,
                            Sessions = row.Sessions,
                            EngagedSessions = 0,
                            EngagementRate = 0,
                            Conversions = 0
                        });
                    }
                    else
                    {
                        existing.Sessions = row.Sessions;
                        existing.UpdatedAt = DateTime.UtcNow;
                    }
                }

                var sourceKeyRows = await RunReportAsync(token, property.PropertyId, startDate, endDate,
                    new[] { "date", "sessionSource", "sessionMedium" },
                    new[] { "keyEvents" }, limit: 1000, throwOnFailure: true);
                foreach (var row in sourceKeyRows)
                {
                    if (!row.Date.HasValue) continue;
                    var existing = await _db.Ga4Metrics.FirstOrDefaultAsync(m =>
                        m.Ga4PropertyId == propertyId && m.Date == row.Date.Value &&
                        m.SessionSource == row.SessionSource && m.SessionMedium == row.SessionMedium && m.PagePath == null
                        && m.Country == null && m.DeviceCategory == null && m.SessionDefaultChannelGroup == null && m.EventName == null);
                    if (existing != null)
                    {
                        existing.Conversions = row.Conversions;
                        existing.UpdatedAt = DateTime.UtcNow;
                    }
                }

                var channelSessionRows = await RunReportAsync(token, property.PropertyId, startDate, endDate,
                    new[] { "date", "sessionDefaultChannelGroup" }, new[] { "sessions" }, limit: 5000, throwOnFailure: true);
                foreach (var row in channelSessionRows)
                {
                    if (!row.Date.HasValue || string.IsNullOrWhiteSpace(row.SessionDefaultChannelGroup)) continue;
                    var existing = await _db.Ga4Metrics.FirstOrDefaultAsync(m =>
                        m.Ga4PropertyId == propertyId && m.Date == row.Date.Value
                        && m.SessionDefaultChannelGroup == row.SessionDefaultChannelGroup
                        && m.PagePath == null && m.SessionSource == null && m.SessionMedium == null && m.Country == null && m.DeviceCategory == null && m.EventName == null);
                    if (existing == null)
                    {
                        _db.Ga4Metrics.Add(new Ga4Metric
                        {
                            Ga4PropertyId = propertyId, TenantId = property.TenantId, Date = row.Date.Value,
                            SessionDefaultChannelGroup = row.SessionDefaultChannelGroup,
                            Sessions = row.Sessions, Conversions = 0, EngagedSessions = 0, EngagementRate = 0
                        });
                    }
                    else
                    {
                        existing.Sessions = row.Sessions;
                        existing.UpdatedAt = DateTime.UtcNow;
                    }
                }

                var channelKeyRows = await RunReportAsync(token, property.PropertyId, startDate, endDate,
                    new[] { "date", "sessionDefaultChannelGroup" }, new[] { "keyEvents" }, limit: 5000, throwOnFailure: true);
                foreach (var row in channelKeyRows)
                {
                    if (!row.Date.HasValue || string.IsNullOrWhiteSpace(row.SessionDefaultChannelGroup)) continue;
                    var existing = await _db.Ga4Metrics.FirstOrDefaultAsync(m =>
                        m.Ga4PropertyId == propertyId && m.Date == row.Date.Value
                        && m.SessionDefaultChannelGroup == row.SessionDefaultChannelGroup
                        && m.PagePath == null && m.SessionSource == null && m.SessionMedium == null && m.Country == null && m.DeviceCategory == null && m.EventName == null);
                    if (existing != null)
                    {
                        existing.Conversions = row.Conversions;
                        existing.UpdatedAt = DateTime.UtcNow;
                    }
                }

                var countrySessionRows = await RunReportAsync(token, property.PropertyId, startDate, endDate,
                    new[] { "date", "country" }, new[] { "sessions" }, limit: 5000, throwOnFailure: true);
                foreach (var row in countrySessionRows)
                {
                    if (!row.Date.HasValue || string.IsNullOrWhiteSpace(row.Country)) continue;
                    var existing = await _db.Ga4Metrics.FirstOrDefaultAsync(m =>
                        m.Ga4PropertyId == propertyId && m.Date == row.Date.Value && m.Country == row.Country
                        && m.PagePath == null && m.SessionSource == null && m.SessionMedium == null && m.DeviceCategory == null && m.SessionDefaultChannelGroup == null && m.EventName == null);
                    if (existing == null)
                    {
                        _db.Ga4Metrics.Add(new Ga4Metric
                        {
                            Ga4PropertyId = propertyId, TenantId = property.TenantId, Date = row.Date.Value,
                            Country = row.Country, Sessions = row.Sessions, Conversions = 0, EngagedSessions = 0, EngagementRate = 0
                        });
                    }
                    else
                    {
                        existing.Sessions = row.Sessions;
                        existing.UpdatedAt = DateTime.UtcNow;
                    }
                }

                var countryKeyRows = await RunReportAsync(token, property.PropertyId, startDate, endDate,
                    new[] { "date", "country" }, new[] { "keyEvents" }, limit: 5000, throwOnFailure: true);
                foreach (var row in countryKeyRows)
                {
                    if (!row.Date.HasValue || string.IsNullOrWhiteSpace(row.Country)) continue;
                    var existing = await _db.Ga4Metrics.FirstOrDefaultAsync(m =>
                        m.Ga4PropertyId == propertyId && m.Date == row.Date.Value && m.Country == row.Country
                        && m.PagePath == null && m.SessionSource == null && m.SessionMedium == null && m.DeviceCategory == null && m.SessionDefaultChannelGroup == null && m.EventName == null);
                    if (existing != null)
                    {
                        existing.Conversions = row.Conversions;
                        existing.UpdatedAt = DateTime.UtcNow;
                    }
                }

                var deviceSessionRows = await RunReportAsync(token, property.PropertyId, startDate, endDate,
                    new[] { "date", "deviceCategory" }, new[] { "sessions" }, limit: 5000, throwOnFailure: true);
                foreach (var row in deviceSessionRows)
                {
                    if (!row.Date.HasValue || string.IsNullOrWhiteSpace(row.DeviceCategory)) continue;
                    var existing = await _db.Ga4Metrics.FirstOrDefaultAsync(m =>
                        m.Ga4PropertyId == propertyId && m.Date == row.Date.Value && m.DeviceCategory == row.DeviceCategory
                        && m.PagePath == null && m.SessionSource == null && m.SessionMedium == null && m.Country == null && m.SessionDefaultChannelGroup == null && m.EventName == null);
                    if (existing == null)
                    {
                        _db.Ga4Metrics.Add(new Ga4Metric
                        {
                            Ga4PropertyId = propertyId, TenantId = property.TenantId, Date = row.Date.Value,
                            DeviceCategory = row.DeviceCategory, Sessions = row.Sessions, Conversions = 0, EngagedSessions = 0, EngagementRate = 0
                        });
                    }
                    else
                    {
                        existing.Sessions = row.Sessions;
                        existing.UpdatedAt = DateTime.UtcNow;
                    }
                }

                var deviceKeyRows = await RunReportAsync(token, property.PropertyId, startDate, endDate,
                    new[] { "date", "deviceCategory" }, new[] { "keyEvents" }, limit: 5000, throwOnFailure: true);
                foreach (var row in deviceKeyRows)
                {
                    if (!row.Date.HasValue || string.IsNullOrWhiteSpace(row.DeviceCategory)) continue;
                    var existing = await _db.Ga4Metrics.FirstOrDefaultAsync(m =>
                        m.Ga4PropertyId == propertyId && m.Date == row.Date.Value && m.DeviceCategory == row.DeviceCategory
                        && m.PagePath == null && m.SessionSource == null && m.SessionMedium == null && m.Country == null && m.SessionDefaultChannelGroup == null && m.EventName == null);
                    if (existing != null)
                    {
                        existing.Conversions = row.Conversions;
                        existing.UpdatedAt = DateTime.UtcNow;
                    }
                }

                // City breakdown
                var cityRows = await RunReportAsync(token, property.PropertyId, startDate, endDate,
                    new[] { "date", "city" }, new[] { "sessions", "keyEvents" }, limit: 5000, throwOnFailure: true);
                foreach (var row in cityRows)
                {
                    if (!row.Date.HasValue || string.IsNullOrWhiteSpace(row.City)) continue;
                    var existing = await _db.Ga4Metrics.FirstOrDefaultAsync(m =>
                        m.Ga4PropertyId == propertyId && m.Date == row.Date.Value && m.City == row.City
                        && m.PagePath == null && m.SessionSource == null && m.SessionMedium == null
                        && m.Country == null && m.DeviceCategory == null && m.SessionDefaultChannelGroup == null && m.EventName == null && m.SessionCampaignName == null);
                    if (existing == null)
                        _db.Ga4Metrics.Add(new Ga4Metric
                        {
                            Ga4PropertyId = propertyId, TenantId = property.TenantId, Date = row.Date.Value,
                            City = row.City, Sessions = row.Sessions, Conversions = row.Conversions, EngagedSessions = 0, EngagementRate = 0
                        });
                    else
                    { existing.Sessions = row.Sessions; existing.Conversions = row.Conversions; existing.UpdatedAt = DateTime.UtcNow; }
                }

                // Campaign breakdown
                var campaignRows = await RunReportAsync(token, property.PropertyId, startDate, endDate,
                    new[] { "date", "sessionCampaignName" }, new[] { "sessions", "keyEvents" }, limit: 5000, throwOnFailure: true);
                foreach (var row in campaignRows)
                {
                    if (!row.Date.HasValue || string.IsNullOrWhiteSpace(row.Campaign)) continue;
                    var existing = await _db.Ga4Metrics.FirstOrDefaultAsync(m =>
                        m.Ga4PropertyId == propertyId && m.Date == row.Date.Value && m.SessionCampaignName == row.Campaign
                        && m.PagePath == null && m.SessionSource == null && m.SessionMedium == null
                        && m.Country == null && m.DeviceCategory == null && m.SessionDefaultChannelGroup == null && m.EventName == null && m.City == null);
                    if (existing == null)
                        _db.Ga4Metrics.Add(new Ga4Metric
                        {
                            Ga4PropertyId = propertyId, TenantId = property.TenantId, Date = row.Date.Value,
                            SessionCampaignName = row.Campaign, Sessions = row.Sessions, Conversions = row.Conversions, EngagedSessions = 0, EngagementRate = 0
                        });
                    else
                    { existing.Sessions = row.Sessions; existing.Conversions = row.Conversions; existing.UpdatedAt = DateTime.UtcNow; }
                }
            }

            if (syncEv)
            {
                var eventCountRows = await RunReportAsync(token, property.PropertyId, startDate, endDate,
                    new[] { "date", "eventName" }, new[] { "eventCount" }, limit: 10000, throwOnFailure: true);
                foreach (var row in eventCountRows)
                {
                    if (!row.Date.HasValue || string.IsNullOrWhiteSpace(row.EventName)) continue;
                    var existing = await _db.Ga4Metrics.FirstOrDefaultAsync(m =>
                        m.Ga4PropertyId == propertyId && m.Date == row.Date.Value && m.EventName == row.EventName
                        && m.PagePath == null && m.SessionSource == null && m.SessionMedium == null && m.Country == null
                        && m.DeviceCategory == null && m.SessionDefaultChannelGroup == null);
                    if (existing == null)
                    {
                        _db.Ga4Metrics.Add(new Ga4Metric
                        {
                            Ga4PropertyId = propertyId, TenantId = property.TenantId, Date = row.Date.Value,
                            EventName = row.EventName, EventCount = row.EventCount, Conversions = 0,
                            EngagedSessions = 0, EngagementRate = 0
                        });
                    }
                    else
                    {
                        existing.EventCount = row.EventCount;
                        existing.UpdatedAt = DateTime.UtcNow;
                    }
                }

                var eventKeyRows = await RunReportAsync(token, property.PropertyId, startDate, endDate,
                    new[] { "date", "eventName" }, new[] { "keyEvents" }, limit: 10000, throwOnFailure: true);
                foreach (var row in eventKeyRows)
                {
                    if (!row.Date.HasValue || string.IsNullOrWhiteSpace(row.EventName)) continue;
                    var existing = await _db.Ga4Metrics.FirstOrDefaultAsync(m =>
                        m.Ga4PropertyId == propertyId && m.Date == row.Date.Value && m.EventName == row.EventName
                        && m.PagePath == null && m.SessionSource == null && m.SessionMedium == null && m.Country == null
                        && m.DeviceCategory == null && m.SessionDefaultChannelGroup == null);
                    if (existing != null)
                    {
                        existing.Conversions = row.Conversions;
                        existing.UpdatedAt = DateTime.UtcNow;
                    }
                }
            }

            property.LastSyncedAtUtc = DateTime.UtcNow;
            property.LastSyncErrorMessage = null;
            property.LastSyncErrorAtUtc = null;
            await _db.SaveChangesAsync();
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "GA4 sync failed for property {PropertyId}", propertyId);
            var msg = ex is Ga4SyncException gx ? gx.Message : ex.Message;
            await RecordFailureAsync(msg);
            if (throwOnFailure) throw;
        }
    }

    public async Task<Ga4SummaryDto?> TryGetDashboardSummaryFromApiAsync(Guid propertyId, DateOnly start, DateOnly end, CancellationToken cancellationToken = default)
    {
        var property = await _db.Ga4Properties.AsNoTracking()
            .FirstOrDefaultAsync(p => p.Id == propertyId, cancellationToken);
        if (property == null) return null;

        var conn = await _db.GoogleConnections.FirstOrDefaultAsync(c => c.Id == property.GoogleConnectionId, cancellationToken);
        if (conn == null) return null;

        var token = await EnsureValidTokenAsync(conn);
        if (token == null) return null;

        try
        {
            var metrics = new[] { "sessions", "totalUsers", "newUsers", "screenPageViews", "bounceRate", "averageSessionDuration", "engagedSessions", "engagementRate" };
            var dailyTask = RunReportAsync(token, property.PropertyId, start, end, new[] { "date" }, metrics, limit: 500, throwOnFailure: false);
            var keysTask = RunReportAsync(token, property.PropertyId, start, end, new[] { "date" }, new[] { "keyEvents" }, limit: 500, throwOnFailure: false);
            await Task.WhenAll(dailyTask, keysTask);
            var dailyRows = await dailyTask;
            var keyRows = await keysTask;

            var keyByDate = keyRows
                .Where(r => r.Date.HasValue)
                .GroupBy(r => r.Date!.Value)
                .ToDictionary(g => g.Key, g => g.Sum(x => x.Conversions));

            var daily = new List<Ga4DailyDto>();
            foreach (var row in dailyRows.Where(r => r.Date.HasValue).OrderBy(r => r.Date))
            {
                var d = row.Date!.Value;
                keyByDate.TryGetValue(d, out var conv);
                daily.Add(new Ga4DailyDto
                {
                    Date = d,
                    Sessions = row.Sessions,
                    Users = row.Users,
                    PageViews = row.PageViews,
                    Conversions = conv,
                    EngagedSessions = row.EngagedSessions,
                    EngagementRate = row.EngagementRate,
                    BounceRate = row.BounceRate
                });
            }

            if (daily.Count == 0)
                return null;

            var currSessions = daily.Sum(d => d.Sessions);
            var currConversions = daily.Sum(d => d.Conversions);
            var currEngaged = daily.Sum(d => d.EngagedSessions);
            var currAvgEngagementRate = daily.Average(d => d.EngagementRate);
            var sessionConvRate = currSessions > 0 ? (double)currConversions / currSessions : 0;

            var totalNewUsers = dailyRows.Where(r => r.Date.HasValue).Sum(r => r.NewUsers);

            return new Ga4SummaryDto
            {
                TotalSessions = currSessions,
                TotalUsers = daily.Sum(d => d.Users),
                TotalNewUsers = totalNewUsers,
                TotalPageViews = daily.Sum(d => d.PageViews),
                TotalConversions = currConversions,
                TotalEngagedSessions = currEngaged,
                AvgEngagementRate = Math.Round(currAvgEngagementRate, 6),
                SessionConversionRate = Math.Round(sessionConvRate, 4),
                AvgBounceRate = daily.Average(d => d.BounceRate),
                SessionsChangePct = 0,
                NewUsersChangePct = 0,
                ConversionsChangePct = 0,
                EngagedSessionsChangePct = 0,
                EngagementRateChangePct = 0,
                LastSyncedAtUtc = property.LastSyncedAtUtc,
                LastSyncErrorAtUtc = property.LastSyncErrorAtUtc,
                LastSyncErrorMessage = property.LastSyncErrorMessage,
                Daily = daily,
            };
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "GA4 live dashboard summary failed for property {PropertyId}", propertyId);
            return null;
        }
    }

    private static int IndexOfMetric(IReadOnlyList<string?> headers, string name)
    {
        for (var i = 0; i < headers.Count; i++)
        {
            if (string.Equals(headers[i], name, StringComparison.OrdinalIgnoreCase)) return i;
        }
        return -1;
    }

    private static long ParseMetricLong(IReadOnlyList<string?> values, IReadOnlyList<string?> headers, params string[] names)
    {
        foreach (var n in names)
        {
            var idx = IndexOfMetric(headers, n);
            if (idx < 0 || idx >= values.Count) continue;
            var s = values[idx];
            if (string.IsNullOrEmpty(s)) continue;
            if (long.TryParse(s, NumberStyles.Integer, CultureInfo.InvariantCulture, out var l)) return l;
            if (double.TryParse(s, NumberStyles.Any, CultureInfo.InvariantCulture, out var d)) return (long)Math.Round(d);
        }
        return 0;
    }

    private static double ParseMetricDouble(IReadOnlyList<string?> values, IReadOnlyList<string?> headers, params string[] names)
    {
        foreach (var n in names)
        {
            var idx = IndexOfMetric(headers, n);
            if (idx < 0 || idx >= values.Count) continue;
            var s = values[idx];
            if (string.IsNullOrEmpty(s)) continue;
            if (double.TryParse(s, NumberStyles.Any, CultureInfo.InvariantCulture, out var d)) return d;
        }
        return 0;
    }

    private async Task<string?> EnsureValidTokenAsync(GoogleConnection connection)
    {
        if (DateTime.UtcNow < connection.TokenExpiresAtUtc.AddMinutes(-5))
            return connection.AccessToken;

        if (string.IsNullOrEmpty(connection.RefreshToken)) return null;

        var result = await _authService.RefreshAccessTokenAsync(connection.RefreshToken);
        if (!result.Success) return null;

        connection.AccessToken = result.AccessToken;
        connection.TokenExpiresAtUtc = result.ExpiresAtUtc;
        connection.UpdatedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync();
        return result.AccessToken;
    }

    public async Task<Ga4RealtimeData> RunRealtimeReportAsync(string accessToken, string propertyId)
    {
        var result = new Ga4RealtimeData();
        var url = $"https://analyticsdata.googleapis.com/v1beta/properties/{propertyId}:runRealtimeReport";

        async Task<JsonElement?> CallRealtime(object body)
        {
            using var req = new HttpRequestMessage(HttpMethod.Post, url);
            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
            req.Content = JsonContent.Create(body);
            var resp = await _httpClient.SendAsync(req);
            if (!resp.IsSuccessStatusCode)
            {
                var err = await resp.Content.ReadAsStringAsync();
                _logger.LogWarning("GA4 Realtime {Status}: {Body}", resp.StatusCode, err.Length > 300 ? err[..300] : err);
                return null;
            }
            return await resp.Content.ReadFromJsonAsync<JsonElement>();
        }

        static int ParseInt(JsonElement row, int metricIdx = 0)
        {
            try { return int.TryParse(row.GetProperty("metricValues")[metricIdx].GetProperty("value").GetString(), out var i) ? i : 0; }
            catch { return 0; }
        }

        static string Dim(JsonElement row, int dimIdx)
        {
            try { return row.GetProperty("dimensionValues")[dimIdx].GetProperty("value").GetString() ?? ""; }
            catch { return ""; }
        }

        static List<JsonElement> Rows(JsonElement? json)
        {
            if (json == null) return new();
            return json.Value.TryGetProperty("rows", out var r) ? r.EnumerateArray().ToList() : new();
        }

        // ── 1. Per-minute: dùng minutesAgo → tổng 30 phút, 5 phút, chart ──────
        var minJson = await CallRealtime(new
        {
            dimensions = new[] { new { name = "minutesAgo" } },
            metrics = new[] { new { name = "activeUsers" } }
        });
        var perMin = Rows(minJson)
            .Select(r => (min: int.TryParse(Dim(r, 0), out var m) ? m : 999, users: ParseInt(r)))
            .Where(x => x.min <= 29).ToList();

        result.ActiveUsers = perMin.Sum(x => x.users);
        result.ActiveUsersLast5Min = perMin.Where(x => x.min <= 4).Sum(x => x.users);
        result.UsersPerMinute = Enumerable.Range(0, 30)
            .Select(m => new Ga4RealtimeMinuteDto { MinutesAgo = m, ActiveUsers = perMin.FirstOrDefault(x => x.min == m).users })
            .ToList();

        // ── 2. Top pages (activeUsers) ────────────────────────────────────────
        var pageJson = await CallRealtime(new
        {
            dimensions = new[] { new { name = "unifiedPagePathScreen" } },
            metrics = new[] { new { name = "activeUsers" } }
        });
        result.TopPages = Rows(pageJson)
            .Select(r => new Ga4RealtimePageDto { PagePath = Dim(r, 0), ActiveUsers = ParseInt(r) })
            .OrderByDescending(x => x.ActiveUsers).Take(10).ToList();

        // ── 3. Top page titles (screenPageViews) ──────────────────────────────
        var titleJson = await CallRealtime(new
        {
            dimensions = new[] { new { name = "unifiedPageScreen" }, new { name = "unifiedPagePathScreen" } },
            metrics = new[] { new { name = "screenPageViews" } }
        });
        result.TopPageTitles = Rows(titleJson)
            .Select(r => new Ga4RealtimePageTitleDto { PageTitle = Dim(r, 0), PagePath = Dim(r, 1), ScreenPageViews = ParseInt(r) })
            .OrderByDescending(x => x.ScreenPageViews).Take(10).ToList();

        // ── 4. Top sources/medium ─────────────────────────────────────────────
        var srcJson = await CallRealtime(new
        {
            dimensions = new[] { new { name = "firstUserSource" }, new { name = "firstUserMedium" } },
            metrics = new[] { new { name = "activeUsers" } }
        });
        result.TopSources = Rows(srcJson)
            .Select(r => new Ga4RealtimeSourceDto
            {
                Source = Dim(r, 0) is "" or "(not set)" ? "(direct)" : Dim(r, 0),
                Medium = Dim(r, 1) is "" or "(not set)" ? "(none)" : Dim(r, 1),
                ActiveUsers = ParseInt(r)
            })
            .OrderByDescending(x => x.ActiveUsers).Take(10).ToList();

        // ── 5. Top countries ──────────────────────────────────────────────────
        var ctrJson = await CallRealtime(new
        {
            dimensions = new[] { new { name = "countryId" } },
            metrics = new[] { new { name = "activeUsers" } }
        });
        result.TopCountries = Rows(ctrJson)
            .Select(r => new Ga4RealtimeCountryDto { Country = Dim(r, 0) is "" ? "Unknown" : Dim(r, 0), ActiveUsers = ParseInt(r) })
            .OrderByDescending(x => x.ActiveUsers).Take(10).ToList();

        // ── 6. Top devices ────────────────────────────────────────────────────
        var devJson = await CallRealtime(new
        {
            dimensions = new[] { new { name = "deviceCategory" } },
            metrics = new[] { new { name = "activeUsers" } }
        });
        result.TopDevices = Rows(devJson)
            .Select(r => new Ga4RealtimeDeviceDto { DeviceCategory = Dim(r, 0), ActiveUsers = ParseInt(r) })
            .OrderByDescending(x => x.ActiveUsers).Take(5).ToList();

        return result;
    }

    public async Task<Ga4FunnelResult> RunFunnelReportAsync(string accessToken, string propertyId, Ga4FunnelRequest request)
    {
        var result = new Ga4FunnelResult
        {
            FunnelName = request.FunnelName,
            StartDate = request.StartDate,
            EndDate = request.EndDate
        };

        if (request.Steps.Count == 0) return result;

        var eventNames = request.Steps.Select(s => s.EventName).ToArray();

        var body = new
        {
            dateRanges = new[] { new { startDate = request.StartDate.ToString("yyyy-MM-dd"), endDate = request.EndDate.ToString("yyyy-MM-dd") } },
            dimensions = new[] { new { name = "eventName" } },
            metrics = new[] { new { name = "eventCount" } },
            dimensionFilter = new
            {
                orGroup = new
                {
                    expressions = eventNames.Select(e => new
                    {
                        filter = new { fieldName = "eventName", stringFilter = new { matchType = "EXACT", value = e } }
                    }).ToArray()
                }
            },
            limit = 100
        };

        using var req = new HttpRequestMessage(HttpMethod.Post,
            $"https://analyticsdata.googleapis.com/v1beta/properties/{propertyId}:runReport");
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
        req.Content = JsonContent.Create(body);

        var resp = await _httpClient.SendAsync(req);
        var eventCounts = new Dictionary<string, long>(StringComparer.OrdinalIgnoreCase);

        if (resp.IsSuccessStatusCode)
        {
            var json = await resp.Content.ReadFromJsonAsync<JsonElement>();
            if (json.TryGetProperty("rows", out var rows))
            {
                foreach (var row in rows.EnumerateArray())
                {
                    var eName = row.GetProperty("dimensionValues")[0].GetProperty("value").GetString() ?? "";
                    var count = long.TryParse(row.GetProperty("metricValues")[0].GetProperty("value").GetString(), out var c) ? c : 0;
                    eventCounts[eName] = count;
                }
            }
        }

        long firstCount = 0;
        for (var i = 0; i < request.Steps.Count; i++)
        {
            var step = request.Steps[i];
            var count = eventCounts.TryGetValue(step.EventName, out var c) ? c : 0;
            if (i == 0) firstCount = count;
            var prevCount = i == 0 ? count : result.Steps[i - 1].EventCount;
            result.Steps.Add(new Ga4FunnelStepResult
            {
                Name = step.Name,
                EventName = step.EventName,
                EventCount = count,
                RateFromFirst = firstCount > 0 ? (double)count / firstCount : 0,
                RateFromPrevious = prevCount > 0 ? (double)count / prevCount : 0,
                DroppedFromPrevious = i == 0 ? 0 : Math.Max(0, prevCount - count)
            });
        }

        return result;
    }
}
