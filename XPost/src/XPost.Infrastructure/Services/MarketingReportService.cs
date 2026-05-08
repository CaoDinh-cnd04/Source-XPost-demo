using System.Net;
using System.Text;
using Microsoft.EntityFrameworkCore;
using PuppeteerSharp;
using PuppeteerSharp.Media;
using XPost.Application.DTOs.Marketing;
using XPost.Application.Interfaces;
using XPost.Domain.Entities;
using XPost.Infrastructure.Persistence;

namespace XPost.Infrastructure.Services;

public class MarketingReportService : IReportService
{
    private readonly ApplicationDbContext _db;
    private readonly IEmailService _emailService;
    private readonly IGscService _gscService;
    private readonly IGa4Service _ga4Service;
    private static readonly SemaphoreSlim _browserLock = new(1, 1);

    public MarketingReportService(
        ApplicationDbContext db,
        IEmailService emailService,
        IGscService gscService,
        IGa4Service ga4Service)
    {
        _db = db;
        _emailService = emailService;
        _gscService = gscService;
        _ga4Service = ga4Service;
    }

    public async Task<string> GenerateReportHtmlAsync(Guid scheduleId)
    {
        var schedule = await _db.ReportSchedules
            .Include(r => r.GscSite)
            .Include(r => r.Ga4Property)
            .FirstOrDefaultAsync(r => r.Id == scheduleId)
            ?? throw new InvalidOperationException("Schedule not found");

        var lang = schedule.Language == "vi";
        var (startDate, endDate) = GetReportPeriodInclusive(schedule);
        var days = endDate.DayNumber - startDate.DayNumber + 1;
        var prevEnd = startDate.AddDays(-1);
        var prevStart = prevEnd.AddDays(-(days - 1));
        var sb = new StringBuilder();
        AppendEmailOpen(sb, schedule, lang, startDate, endDate);

        // ── GSC ──────────────────────────────────────────────────────────────────
        if (schedule.GscSiteId.HasValue)
        {
            var gscCurr = await _db.GscMetrics
                .Where(m => m.GscSiteId == schedule.GscSiteId && m.Date >= startDate && m.Date <= endDate
                    && m.Query == null && m.Page == null)
                .GroupBy(m => 1)
                .Select(g => new { Clicks = g.Sum(m => m.Clicks), Impr = g.Sum(m => m.Impressions), Pos = g.Average(m => m.Position), Ctr = g.Average(m => m.Ctr) })
                .FirstOrDefaultAsync();

            var gscPrev = await _db.GscMetrics
                .Where(m => m.GscSiteId == schedule.GscSiteId && m.Date >= prevStart && m.Date <= prevEnd
                    && m.Query == null && m.Page == null)
                .GroupBy(m => 1)
                .Select(g => new { Clicks = g.Sum(m => m.Clicks), Impr = g.Sum(m => m.Impressions) })
                .FirstOrDefaultAsync();

            GscSummaryDto? gscLive = null;
            if (gscCurr == null || (gscCurr.Clicks == 0 && gscCurr.Impr == 0))
                gscLive = await _gscService.TryGetSummaryFromApiAsync(schedule.GscSiteId.Value, startDate, endDate);

            var gscClicks = gscLive?.TotalClicks     ?? gscCurr?.Clicks ?? 0;
            var gscImpr   = gscLive?.TotalImpressions ?? gscCurr?.Impr  ?? 0;
            var gscPos    = gscLive?.AvgPosition      ?? gscCurr?.Pos   ?? 0;
            var gscCtr    = gscLive?.AvgCtr           ?? gscCurr?.Ctr   ?? 0;
            var hasGscData = gscClicks > 0 || gscImpr > 0;

            AppendSourceHeading(sb, "Google Search Console", "#2563eb", schedule.GscSite?.SiteUrl, lang);

            double? clicksChg = gscPrev?.Clicks > 0 ? (double)(gscClicks - gscPrev.Clicks) / gscPrev.Clicks : default(double?);
            double? imprChg   = gscPrev?.Impr   > 0 ? (double)(gscImpr   - gscPrev.Impr)   / gscPrev.Impr   : default(double?);

            if (HasSection(schedule, "gsc_overview") && hasGscData)
            {
                AppendMetricsGrid(sb, lang, new (string, string, double?, bool)[]
                {
                    (lang ? "Lượt click" : "Clicks",       gscClicks.ToString("N0"), clicksChg,        false),
                    (lang ? "Hiển thị" : "Impressions",    gscImpr.ToString("N0"),   imprChg,           false),
                    (lang ? "Vị trí TB" : "Avg. position", gscPos.ToString("F1"),    default(double?),  true),
                    ("CTR",                                 gscCtr.ToString("P2"),    default(double?),  false),
                });
            }
            else if (HasSection(schedule, "gsc_overview") && !hasGscData)
                AppendNote(sb, lang ? "Không có dữ liệu GSC trong kỳ này." : "No GSC data for this period.");

            if (HasSection(schedule, "gsc_keywords"))
            {
                var topQ = (gscLive != null && gscLive.TopQueries.Count > 0)
                    ? gscLive.TopQueries.Take(10)
                        .Select(q => new[] { q.Query ?? "", q.Clicks.ToString("N0"), q.Position.ToString("F1"), q.Ctr.ToString("P2") }).ToList()
                    : (await _db.GscMetrics
                        .Where(m => m.GscSiteId == schedule.GscSiteId && m.Date >= startDate && m.Date <= endDate && m.Query != null)
                        .GroupBy(m => m.Query)
                        .Select(g => new { Q = g.Key, C = g.Sum(m => m.Clicks), P = g.Average(m => m.Position), Ct = g.Average(m => m.Ctr) })
                        .OrderByDescending(g => g.C).Take(10).ToListAsync())
                        .Select(r => new[] { r.Q ?? "", r.C.ToString("N0"), r.P.ToString("F1"), r.Ct.ToString("P2") }).ToList();
                if (topQ.Count > 0)
                {
                    AppendTableHeading(sb, lang ? "Từ khoá hàng đầu" : "Top keywords");
                    AppendDataTable(sb,
                        new[] { lang ? "Từ khoá" : "Keyword", "Clicks", lang ? "Vị trí TB" : "Avg pos.", "CTR" },
                        topQ, wideFirst: true);
                }
            }

            if (HasSection(schedule, "gsc_pages"))
            {
                var topP = await _db.GscMetrics
                    .Where(m => m.GscSiteId == schedule.GscSiteId && m.Date >= startDate && m.Date <= endDate && m.Page != null && m.Query == null)
                    .GroupBy(m => m.Page)
                    .Select(g => new { Pg = g.Key!, C = g.Sum(m => m.Clicks), I = g.Sum(m => m.Impressions) })
                    .OrderByDescending(g => g.C).Take(10).ToListAsync();
                if (topP.Count > 0)
                {
                    AppendTableHeading(sb, lang ? "Trang hàng đầu" : "Top pages");
                    AppendDataTable(sb,
                        new[] { lang ? "Trang" : "Page", "Clicks", "Impr." },
                        topP.Select(p => new[] { p.Pg, p.C.ToString("N0"), p.I.ToString("N0") }).ToList(), wideFirst: true);
                }
            }

            if (HasSection(schedule, "gsc_declining_queries"))
            {
                var currQPos = await _db.GscMetrics
                    .Where(m => m.GscSiteId == schedule.GscSiteId && m.Date >= startDate && m.Date <= endDate && m.Query != null)
                    .GroupBy(m => m.Query)
                    .Select(g => new { Q = g.Key!, Pos = g.Average(m => m.Position) })
                    .ToListAsync();
                var prevQPos = (await _db.GscMetrics
                    .Where(m => m.GscSiteId == schedule.GscSiteId && m.Date >= prevStart && m.Date <= prevEnd && m.Query != null)
                    .GroupBy(m => m.Query)
                    .Select(g => new { Q = g.Key!, Pos = g.Average(m => m.Position) })
                    .ToListAsync()).ToDictionary(x => x.Q, x => x.Pos);
                var declining = currQPos
                    .Where(c => prevQPos.TryGetValue(c.Q, out var pp) && c.Pos > pp + 0.5)
                    .OrderByDescending(c => c.Pos - prevQPos[c.Q])
                    .Take(10)
                    .Select(c => new[] { c.Q, prevQPos[c.Q].ToString("F1"), c.Pos.ToString("F1"), $"+{c.Pos - prevQPos[c.Q]:F1}" })
                    .ToList();
                if (declining.Count > 0)
                {
                    AppendTableHeading(sb, lang ? "Từ khoá đang giảm thứ hạng" : "Declining keyword rankings");
                    AppendDataTable(sb,
                        new[] { lang ? "Từ khoá" : "Keyword", lang ? "Vị trí cũ" : "Prev. pos", lang ? "Vị trí mới" : "Curr. pos", lang ? "Tụt" : "Drop" },
                        declining, wideFirst: true);
                }
                else if (currQPos.Count > 0 && prevQPos.Count > 0)
                    AppendNote(sb, lang ? "Không có từ khoá nào đang giảm thứ hạng — tốt!" : "No declining keywords found — great!");
            }

            if (HasSection(schedule, "gsc_ctr_opportunities"))
            {
                var allQ = await _db.GscMetrics
                    .Where(m => m.GscSiteId == schedule.GscSiteId && m.Date >= startDate && m.Date <= endDate && m.Query != null)
                    .GroupBy(m => m.Query)
                    .Select(g => new { Q = g.Key!, Impr = g.Sum(m => m.Impressions), Ctr = g.Average(m => m.Ctr), Pos = g.Average(m => m.Position) })
                    .Where(x => x.Impr >= 50)
                    .ToListAsync();
                if (allQ.Count > 0)
                {
                    var avgQ = allQ.Average(x => x.Ctr);
                    var lowCtr = allQ
                        .Where(x => x.Ctr < avgQ && x.Pos <= 20)
                        .OrderByDescending(x => x.Impr).Take(10)
                        .Select(x => new[] { x.Q, x.Impr.ToString("N0"), x.Ctr.ToString("P2"), x.Pos.ToString("F1") })
                        .ToList();
                    if (lowCtr.Count > 0)
                    {
                        AppendTableHeading(sb, lang ? "Cơ hội CTR thấp (nhiều hiển thị, ít click)" : "Low CTR opportunities");
                        AppendDataTable(sb,
                            new[] { lang ? "Từ khoá" : "Keyword", "Impr.", "CTR", lang ? "Vị trí TB" : "Avg pos." },
                            lowCtr, wideFirst: true);
                    }
                }
            }

            if (HasSection(schedule, "gsc_seo_insights"))
            {
                var insights = new List<string>();
                if (gscCtr < 0.03 && gscImpr > 1000)
                    insights.Add(lang ? $"CTR tổng thể {gscCtr:P2} — thấp hơn 3%, nên cải thiện title & meta description." : $"Overall CTR {gscCtr:P2} is below 3% — consider improving title & meta descriptions.");
                if (gscPos > 20)
                    insights.Add(lang ? $"Vị trí trung bình {gscPos:F1} — nhiều từ khoá chưa vào top 20." : $"Average position {gscPos:F1} — many keywords are outside top 20.");
                else if (gscPos is > 10 and <= 20)
                    insights.Add(lang ? $"Vị trí trung bình {gscPos:F1} — tập trung tối ưu nội dung để vào top 10." : $"Average position {gscPos:F1} — optimize content to break into top 10.");
                if (clicksChg.HasValue && clicksChg.Value < -0.10)
                    insights.Add(lang ? $"Lượt click giảm {Math.Abs(clicksChg.Value):P1} — kiểm tra trang mất vị trí." : $"Clicks dropped {Math.Abs(clicksChg.Value):P1} vs prior period — investigate potential ranking drops.");
                else if (clicksChg.HasValue && clicksChg.Value > 0.20)
                    insights.Add(lang ? $"Lượt click tăng {clicksChg.Value:P1} — duy trì chiến lược hiện tại." : $"Strong click growth of {clicksChg.Value:P1} — keep up the current strategy.");
                if (insights.Count > 0)
                {
                    AppendTableHeading(sb, lang ? "Khuyến nghị SEO" : "SEO Insights");
                    sb.Append("<ul style=\"margin:4px 0 16px;padding-left:18px;\">");
                    foreach (var insight in insights)
                        sb.Append($"<li style=\"font-size:12px;color:#334155;line-height:1.7;padding:2px 0;font-family:{F};\">{WebUtility.HtmlEncode(insight)}</li>");
                    sb.Append("</ul>");
                }
                else if (hasGscData)
                    AppendNote(sb, lang ? "Không phát hiện vấn đề SEO nào đáng chú ý trong kỳ này." : "No notable SEO issues detected for this period.");
            }

            if (HasSection(schedule, "gsc_index_overview"))
            {
                var totalTracked = await _db.GscUrlIndexRecords.CountAsync(r => r.GscSiteId == schedule.GscSiteId);
                if (totalTracked > 0)
                {
                    var indexedCount = await _db.GscUrlIndexRecords.CountAsync(r => r.GscSiteId == schedule.GscSiteId && r.IsIndexed);
                    var notIndexedCount = totalTracked - indexedCount;
                    AppendTableHeading(sb, lang ? "Tổng quan Index Coverage" : "Index Coverage");
                    AppendMetricsGrid(sb, lang, new (string, string, double?, bool)[]
                    {
                        (lang ? "Đã theo dõi" : "Tracked URLs",  totalTracked.ToString("N0"),   default(double?), false),
                        (lang ? "Đã index" : "Indexed",           indexedCount.ToString("N0"),   default(double?), false),
                        (lang ? "Chưa index" : "Not indexed",     notIndexedCount.ToString("N0"), default(double?), false),
                        (lang ? "Tỷ lệ index" : "Index rate",    ((double)indexedCount / totalTracked).ToString("P1"), default(double?), false),
                    });
                }
                else
                    AppendNote(sb, lang ? "Chưa có URL nào được theo dõi index." : "No URLs are being tracked for indexing.");
            }

            if (HasSection(schedule, "gsc_index_not_indexed"))
            {
                var reasons = await _db.GscUrlIndexRecords
                    .Where(r => r.GscSiteId == schedule.GscSiteId && !r.IsIndexed)
                    .GroupBy(r => r.ReasonLabel)
                    .Select(g => new { Reason = g.Key, Count = g.Count() })
                    .OrderByDescending(g => g.Count).Take(10).ToListAsync();
                if (reasons.Count > 0)
                {
                    AppendTableHeading(sb, lang ? "Lý do URL chưa được Index" : "Reasons for Not Being Indexed");
                    AppendDataTable(sb,
                        new[] { lang ? "Lý do" : "Reason", lang ? "Số URL" : "URLs" },
                        reasons.Select(r => new[] { r.Reason ?? "Unknown", r.Count.ToString("N0") }).ToList(), wideFirst: true);
                }
                else
                    AppendNote(sb, lang ? "Tất cả URL đang theo dõi đều đã được index." : "All tracked URLs are currently indexed.");
            }

            if (HasSection(schedule, "gsc_sitemaps"))
            {
                AppendTableHeading(sb, lang ? "Sitemap" : "Sitemaps");
                AppendNote(sb, lang
                    ? "Dữ liệu sitemap chưa đồng bộ tự động. Vui lòng kiểm tra trực tiếp trong Google Search Console."
                    : "Sitemap data is not automatically synced. Please check in Google Search Console directly.");
            }
        }

        // ── GA4 ──────────────────────────────────────────────────────────────────
        if (schedule.Ga4PropertyId.HasValue)
        {
            var pid = schedule.Ga4PropertyId.Value;
            var ga4Curr = await _db.Ga4Metrics
                .Where(m => m.Ga4PropertyId == pid && m.Date >= startDate && m.Date <= endDate
                    && m.PagePath == null && m.SessionSource == null && m.SessionMedium == null
                    && m.Country == null && m.DeviceCategory == null && m.SessionDefaultChannelGroup == null
                    && m.EventName == null && m.City == null && m.SessionCampaignName == null)
                .GroupBy(m => 1)
                .Select(g => new { Sessions = g.Sum(m => m.Sessions), Users = g.Sum(m => m.Users), NewUsers = g.Sum(m => m.NewUsers), Views = g.Sum(m => m.PageViews), Conv = g.Sum(m => m.Conversions), EngRate = g.Average(m => m.EngagementRate), Bounce = g.Average(m => m.BounceRate), EngagedSessions = g.Sum(m => m.EngagedSessions), AvgDuration = g.Average(m => m.AvgSessionDuration) })
                .FirstOrDefaultAsync();

            var ga4Prev = await _db.Ga4Metrics
                .Where(m => m.Ga4PropertyId == pid && m.Date >= prevStart && m.Date <= prevEnd
                    && m.PagePath == null && m.SessionSource == null && m.SessionMedium == null
                    && m.Country == null && m.DeviceCategory == null && m.SessionDefaultChannelGroup == null
                    && m.EventName == null && m.City == null && m.SessionCampaignName == null)
                .GroupBy(m => 1)
                .Select(g => new { Sessions = g.Sum(m => m.Sessions), Users = g.Sum(m => m.Users) })
                .FirstOrDefaultAsync();

            Ga4SummaryDto? ga4Live = null;
            if (ga4Curr == null || (ga4Curr.Sessions == 0 && ga4Curr.Users == 0 && ga4Curr.Views == 0))
                ga4Live = await _ga4Service.TryGetDashboardSummaryFromApiAsync(pid, startDate, endDate);

            var sessions = ga4Live?.TotalSessions    ?? ga4Curr?.Sessions ?? 0;
            var users    = ga4Live?.TotalUsers        ?? ga4Curr?.Users    ?? 0;
            var newUsers = ga4Live?.TotalNewUsers     ?? ga4Curr?.NewUsers ?? 0;
            var views    = ga4Live?.TotalPageViews    ?? ga4Curr?.Views    ?? 0;
            var conv     = ga4Live?.TotalConversions  ?? ga4Curr?.Conv     ?? 0;
            var engRate  = ga4Live?.AvgEngagementRate ?? ga4Curr?.EngRate  ?? 0;
            var bounce   = ga4Live?.AvgBounceRate     ?? ga4Curr?.Bounce   ?? 0;
            var hasGa4   = sessions > 0 || users > 0 || views > 0;

            AppendSourceHeading(sb, "Google Analytics 4", "#16a34a", schedule.Ga4Property?.PropertyName, lang);

            if (HasSection(schedule, "ga4_overview") && hasGa4)
            {
                var cvr = sessions > 0 ? (double)conv / sessions : 0;
                double? sessChg  = ga4Prev?.Sessions > 0 ? (double)(sessions - ga4Prev.Sessions) / ga4Prev.Sessions : default(double?);
                double? usersChg = ga4Prev?.Users    > 0 ? (double)(users    - ga4Prev.Users)    / ga4Prev.Users    : default(double?);
                AppendMetricsGrid(sb, lang, new (string, string, double?, bool)[]
                {
                    (lang ? "Phiên" : "Sessions",              sessions.ToString("N0"), sessChg,          false),
                    (lang ? "Người dùng" : "Users",            users.ToString("N0"),    usersChg,         false),
                    (lang ? "Người mới" : "New users",         newUsers.ToString("N0"), default(double?), false),
                    (lang ? "Lượt xem" : "Page views",         views.ToString("N0"),    default(double?), false),
                    ("Conversions",                            conv.ToString("N0"),     default(double?), false),
                    (lang ? "CVR" : "Session CVR",             cvr.ToString("P2"),      default(double?), false),
                    (lang ? "Tỷ lệ tương tác" : "Engagement", engRate.ToString("P1"),  default(double?), false),
                    ("Bounce rate",                            bounce.ToString("P1"),   default(double?), true),
                });
            }
            else if (HasSection(schedule, "ga4_overview") && !hasGa4)
                AppendNote(sb, lang ? "Không có dữ liệu GA4 trong kỳ này (hoặc chưa đồng bộ)." : "No GA4 data for this period.");

            if (HasSection(schedule, "ga4_pages"))
            {
                var topP = await _db.Ga4Metrics
                    .Where(m => m.Ga4PropertyId == pid && m.Date >= startDate && m.Date <= endDate
                        && m.PagePath != null && m.SessionSource == null && m.SessionMedium == null
                        && m.SessionDefaultChannelGroup == null && m.Country == null
                        && m.DeviceCategory == null && m.EventName == null && m.City == null && m.SessionCampaignName == null)
                    .GroupBy(m => m.PagePath)
                    .Select(g => new { P = g.Key!, V = g.Sum(m => m.PageViews), U = g.Sum(m => m.Users), C = g.Sum(m => m.Conversions) })
                    .OrderByDescending(g => g.V).Take(10).ToListAsync();
                if (topP.Count > 0)
                {
                    AppendTableHeading(sb, lang ? "Trang được xem nhiều" : "Top pages");
                    AppendDataTable(sb,
                        new[] { lang ? "Đường dẫn" : "Page path", lang ? "Lượt xem" : "Views", lang ? "Người dùng" : "Users", "Conv." },
                        topP.Select(p => new[] { p.P, p.V.ToString("N0"), p.U.ToString("N0"), p.C.ToString("N0") }).ToList(), wideFirst: true);
                }
            }

            if (HasSection(schedule, "ga4_channels"))
            {
                var ch = await _db.Ga4Metrics
                    .Where(m => m.Ga4PropertyId == pid && m.Date >= startDate && m.Date <= endDate
                        && m.SessionDefaultChannelGroup != null && m.PagePath == null && m.Country == null
                        && m.DeviceCategory == null && m.EventName == null && m.City == null)
                    .GroupBy(m => m.SessionDefaultChannelGroup)
                    .Select(g => new { Name = g.Key!, Sessions = g.Sum(m => m.Sessions), Conv = g.Sum(m => m.Conversions) })
                    .OrderByDescending(g => g.Sessions).Take(8).ToListAsync();
                if (ch.Count > 0)
                {
                    AppendTableHeading(sb, lang ? "Kênh thu hút" : "Acquisition channels");
                    AppendBarChart(sb, ch.Select(c => (c.Name, c.Sessions, ch.Sum(x => x.Sessions), c.Conv)).ToList(), "#2563eb", lang);
                }
            }

            if (HasSection(schedule, "ga4_countries"))
            {
                var cn = await _db.Ga4Metrics
                    .Where(m => m.Ga4PropertyId == pid && m.Date >= startDate && m.Date <= endDate
                        && m.Country != null && m.PagePath == null && m.DeviceCategory == null
                        && m.SessionDefaultChannelGroup == null && m.EventName == null)
                    .GroupBy(m => m.Country)
                    .Select(g => new { Name = g.Key!, Sessions = g.Sum(m => m.Sessions), Conv = g.Sum(m => m.Conversions) })
                    .OrderByDescending(g => g.Sessions).Take(10).ToListAsync();
                if (cn.Count > 0)
                {
                    AppendTableHeading(sb, lang ? "Quốc gia hàng đầu" : "Top countries");
                    AppendBarChart(sb, cn.Select(c => (c.Name, c.Sessions, cn.Sum(x => x.Sessions), c.Conv)).ToList(), "#7c3aed", lang);
                }
            }

            if (HasSection(schedule, "ga4_devices"))
            {
                var dv = await _db.Ga4Metrics
                    .Where(m => m.Ga4PropertyId == pid && m.Date >= startDate && m.Date <= endDate
                        && m.DeviceCategory != null && m.PagePath == null && m.Country == null
                        && m.SessionDefaultChannelGroup == null && m.EventName == null && m.City == null)
                    .GroupBy(m => m.DeviceCategory)
                    .Select(g => new { Name = g.Key!, Sessions = g.Sum(m => m.Sessions) })
                    .OrderByDescending(g => g.Sessions).ToListAsync();
                if (dv.Count > 0)
                {
                    AppendTableHeading(sb, lang ? "Thiết bị" : "Devices");
                    AppendBarChart(sb, dv.Select(d => (d.Name, d.Sessions, dv.Sum(x => x.Sessions), 0L)).ToList(), "#16a34a", lang);
                }
            }

            if (HasSection(schedule, "ga4_new_vs_returning") && hasGa4)
            {
                var returning = Math.Max(0, users - newUsers);
                var newPct    = users > 0 ? (double)newUsers  / users : 0;
                var retPct    = users > 0 ? (double)returning / users : 0;
                AppendTableHeading(sb, lang ? "Người dùng mới & quay lại" : "New vs. Returning Users");
                AppendMetricsGrid(sb, lang, new (string, string, double?, bool)[]
                {
                    (lang ? "Người dùng mới"  : "New users",      newUsers.ToString("N0"),  null, false),
                    (lang ? "Người dùng cũ"   : "Returning users", returning.ToString("N0"), null, false),
                    (lang ? "Tỷ lệ người mới" : "New user rate",  newPct.ToString("P1"),    null, false),
                    (lang ? "Tỷ lệ quay lại"  : "Return rate",    retPct.ToString("P1"),    null, false),
                });
            }

            if (HasSection(schedule, "ga4_landing_pages"))
            {
                var lp = await _db.Ga4Metrics
                    .Where(m => m.Ga4PropertyId == pid && m.Date >= startDate && m.Date <= endDate
                        && m.PagePath != null && m.SessionSource == null && m.SessionMedium == null
                        && m.SessionDefaultChannelGroup == null && m.Country == null
                        && m.DeviceCategory == null && m.EventName == null && m.City == null && m.SessionCampaignName == null)
                    .GroupBy(m => m.PagePath)
                    .Select(g => new { P = g.Key!, S = g.Sum(m => m.Sessions), B = g.Average(m => m.BounceRate), C = g.Sum(m => m.Conversions) })
                    .Where(x => x.S > 0)
                    .OrderByDescending(g => g.S).Take(10).ToListAsync();
                if (lp.Count > 0)
                {
                    AppendTableHeading(sb, lang ? "Trang đích hàng đầu" : "Top landing pages");
                    AppendDataTable(sb,
                        new[] { lang ? "Đường dẫn" : "Page path", lang ? "Phiên" : "Sessions", lang ? "Tỷ lệ thoát" : "Bounce", "Conv." },
                        lp.Select(p => new[] { p.P, p.S.ToString("N0"), p.B.ToString("P1"), p.C.ToString("N0") }).ToList(), wideFirst: true);
                }
            }

            if (HasSection(schedule, "ga4_traffic_sources"))
            {
                var src = await _db.Ga4Metrics
                    .Where(m => m.Ga4PropertyId == pid && m.Date >= startDate && m.Date <= endDate
                        && m.SessionSource != null && m.PagePath == null && m.Country == null
                        && m.DeviceCategory == null && m.SessionDefaultChannelGroup == null
                        && m.EventName == null && m.City == null)
                    .GroupBy(m => new { m.SessionSource, m.SessionMedium })
                    .Select(g => new { Source = g.Key.SessionSource!, Medium = g.Key.SessionMedium ?? "(none)", Sessions = g.Sum(m => m.Sessions), Conv = g.Sum(m => m.Conversions) })
                    .OrderByDescending(g => g.Sessions).Take(10).ToListAsync();
                if (src.Count > 0)
                {
                    AppendTableHeading(sb, lang ? "Nguồn & Phương tiện" : "Source / Medium");
                    AppendDataTable(sb,
                        new[] { lang ? "Nguồn" : "Source", lang ? "Phương tiện" : "Medium", lang ? "Phiên" : "Sessions", "Conv." },
                        src.Select(s => new[] { s.Source, s.Medium, s.Sessions.ToString("N0"), s.Conv.ToString("N0") }).ToList(), wideFirst: false);
                }
            }

            if (HasSection(schedule, "ga4_conversions"))
            {
                var convByCh = await _db.Ga4Metrics
                    .Where(m => m.Ga4PropertyId == pid && m.Date >= startDate && m.Date <= endDate
                        && m.SessionDefaultChannelGroup != null && m.PagePath == null && m.Country == null
                        && m.DeviceCategory == null && m.EventName == null && m.City == null)
                    .GroupBy(m => m.SessionDefaultChannelGroup)
                    .Select(g => new { Channel = g.Key!, Sessions = g.Sum(m => m.Sessions), Conv = g.Sum(m => m.Conversions) })
                    .Where(x => x.Sessions > 0)
                    .OrderByDescending(g => g.Conv).Take(10).ToListAsync();
                if (convByCh.Count > 0)
                {
                    AppendTableHeading(sb, lang ? "Chuyển đổi theo kênh" : "Conversions by channel");
                    AppendDataTable(sb,
                        new[] { lang ? "Kênh" : "Channel", lang ? "Phiên" : "Sessions", "Conv.", "CVR" },
                        convByCh.Select(c => new[] { c.Channel, c.Sessions.ToString("N0"), c.Conv.ToString("N0"), (c.Sessions > 0 ? (double)c.Conv / c.Sessions : 0).ToString("P2") }).ToList(), wideFirst: true);
                }
                else if (conv > 0 && hasGa4)
                {
                    AppendTableHeading(sb, lang ? "Chuyển đổi" : "Conversions");
                    AppendMetricsGrid(sb, lang, new (string, string, double?, bool)[]
                    {
                        ("Conversions",              conv.ToString("N0"),                                            null, false),
                        (lang ? "CVR" : "Session CVR", (sessions > 0 ? (double)conv / sessions : 0).ToString("P2"), null, false),
                    });
                }
            }

            if (HasSection(schedule, "ga4_events"))
            {
                var events = await _db.Ga4Metrics
                    .Where(m => m.Ga4PropertyId == pid && m.Date >= startDate && m.Date <= endDate
                        && m.EventName != null && m.PagePath == null && m.Country == null
                        && m.DeviceCategory == null && m.SessionDefaultChannelGroup == null && m.City == null)
                    .GroupBy(m => m.EventName)
                    .Select(g => new { Name = g.Key!, Count = g.Sum(m => m.EventCount), Conv = g.Sum(m => m.Conversions) })
                    .OrderByDescending(g => g.Count).Take(12).ToListAsync();
                if (events.Count > 0)
                {
                    AppendTableHeading(sb, lang ? "Top sự kiện" : "Top events");
                    AppendDataTable(sb,
                        new[] { lang ? "Sự kiện" : "Event", lang ? "Số lần" : "Count", "Conv." },
                        events.Select(e => new[] { e.Name, e.Count.ToString("N0"), e.Conv.ToString("N0") }).ToList(), wideFirst: true);
                }
            }

            if (HasSection(schedule, "ga4_engagement") && hasGa4)
            {
                var engSessions = ga4Curr?.EngagedSessions ?? 0;
                var avgDuration = ga4Curr?.AvgDuration     ?? 0;
                var durStr      = avgDuration > 0 ? TimeSpan.FromSeconds(avgDuration).ToString(@"m\:ss") : "—";
                AppendTableHeading(sb, lang ? "Thời gian & Tương tác" : "Engagement metrics");
                AppendMetricsGrid(sb, lang, new (string, string, double?, bool)[]
                {
                    (lang ? "Tỷ lệ tương tác"  : "Engagement rate",   engRate.ToString("P1"),     null, false),
                    ("Bounce rate",                                      bounce.ToString("P1"),      null, true),
                    (lang ? "Phiên tương tác"   : "Engaged sessions",  engSessions.ToString("N0"), null, false),
                    (lang ? "T/g phiên TB"       : "Avg. session dur.", durStr,                     null, false),
                });
            }

            if (HasSection(schedule, "ga4_technology"))
            {
                var tech = await _db.Ga4Metrics
                    .Where(m => m.Ga4PropertyId == pid && m.Date >= startDate && m.Date <= endDate
                        && m.DeviceCategory != null && m.PagePath == null && m.Country == null
                        && m.SessionDefaultChannelGroup == null && m.EventName == null && m.City == null)
                    .GroupBy(m => m.DeviceCategory)
                    .Select(g => new { Name = g.Key!, Sessions = g.Sum(m => m.Sessions), Conv = g.Sum(m => m.Conversions) })
                    .OrderByDescending(g => g.Sessions).ToListAsync();
                if (tech.Count > 0)
                {
                    AppendTableHeading(sb, lang ? "Loại thiết bị" : "Device category");
                    AppendBarChart(sb, tech.Select(d => (d.Name, d.Sessions, tech.Sum(x => x.Sessions), d.Conv)).ToList(), "#0ea5e9", lang);
                }
            }
        }

        AppendEmailClose(sb, lang);
        return sb.ToString();
    }

    public async Task<byte[]> GeneratePdfAsync(Guid scheduleId)
    {
        var html = await GenerateReportHtmlAsync(scheduleId);
        return await RenderPdfFromHtmlAsync(html);
    }

    public async Task ExecuteScheduledReportAsync(Guid scheduleId)
    {
        var schedule = await _db.ReportSchedules.FirstOrDefaultAsync(r => r.Id == scheduleId && r.IsActive);
        if (schedule == null) return;

        // Skip if a RUNNING execution already exists for this schedule (prevents duplicate sends)
        var alreadyRunning = await _db.ReportExecutions
            .AnyAsync(e => e.ReportScheduleId == scheduleId && e.Status == "RUNNING" &&
                           e.StartedAtUtc > DateTime.UtcNow.AddMinutes(-30));
        if (alreadyRunning) return;

        // OnlyWhenVariation: bỏ qua nếu sessions không thay đổi đáng kể
        if (schedule.OnlyWhenVariation && schedule.Ga4PropertyId.HasValue)
        {
            var (prevStart, prevEnd, currStart, currEnd) = GetVariationComparisonWindows(schedule);

            var baseFilter = _db.Ga4Metrics.Where(m =>
                m.Ga4PropertyId == schedule.Ga4PropertyId &&
                m.PagePath == null && m.SessionSource == null && m.SessionMedium == null &&
                m.Country == null && m.DeviceCategory == null && m.SessionDefaultChannelGroup == null &&
                m.EventName == null && m.City == null && m.SessionCampaignName == null);

            var curr = await baseFilter.Where(m => m.Date >= currStart && m.Date <= currEnd).SumAsync(m => m.Sessions);
            var prev = await baseFilter.Where(m => m.Date >= prevStart && m.Date <= prevEnd).SumAsync(m => m.Sessions);

            if (prev > 0 && Math.Abs((double)(curr - prev) / prev) < 0.10)
                return; // biến động < 10% → bỏ qua
        }

        var execution = new ReportExecution
        {
            ReportScheduleId = scheduleId,
            TenantId = schedule.TenantId,
            StartedAtUtc = DateTime.UtcNow,
            Status = "RUNNING"
        };
        _db.ReportExecutions.Add(execution);
        await _db.SaveChangesAsync();

        try
        {
            var subject = $"Marketing Report: {schedule.Name}";
            var emails = schedule.Recipients.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

            if (schedule.Format == "PDF")
            {
                var html = await GenerateReportHtmlAsync(scheduleId);
                var pdf = await RenderPdfFromHtmlAsync(html);
                var fileName = $"{schedule.Name.Replace(" ", "_")}_{DateTime.UtcNow:yyyyMMdd}.pdf";
                foreach (var email in emails)
                    await _emailService.SendEmailWithAttachmentAsync(email, subject, html, pdf, fileName);
            }
            else
            {
                var html = await GenerateReportHtmlAsync(scheduleId);
                foreach (var email in emails)
                    await _emailService.SendEmailAsync(email, subject, html, isHtml: true);
            }

            execution.Status = "COMPLETED";
            execution.CompletedAtUtc = DateTime.UtcNow;
            execution.RecipientsCount = emails.Length;
            schedule.LastRunAtUtc = DateTime.UtcNow;
            schedule.NextRunAtUtc = ComputeNextRun(schedule);
        }
        catch (Exception ex)
        {
            execution.Status = "FAILED";
            execution.CompletedAtUtc = DateTime.UtcNow;
            execution.ErrorMessage = ex.Message;
        }

        await _db.SaveChangesAsync();
    }

    private const string F = "system-ui,-apple-system,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";

    private static void AppendEmailOpen(StringBuilder sb, ReportSchedule s, bool vi, DateOnly start, DateOnly end)
    {
        var title  = WebUtility.HtmlEncode(s.Name);
        var freq   = s.Frequency?.ToUpperInvariant() switch { "DAILY" => vi ? "Hàng ngày" : "Daily", "WEEKLY" => vi ? "Hàng tuần" : "Weekly", "MONTHLY" => vi ? "Hàng tháng" : "Monthly", _ => vi ? "Theo lịch" : "Scheduled" };
        var period = $"{start:dd/MM/yyyy} → {end:dd/MM/yyyy}";
        var pre    = WebUtility.HtmlEncode($"{s.Name} | {period} | {freq}");
        var brand  = WebUtility.HtmlEncode(vi ? "XPost · Báo cáo Marketing" : "XPost · Marketing Report");
        var genAt  = WebUtility.HtmlEncode($"{DateTime.UtcNow:dd/MM/yyyy HH:mm} UTC");

        sb.Append("<!DOCTYPE html>");
        sb.Append($"<html lang=\"{(vi ? "vi" : "en")}\"><head><meta charset=\"utf-8\"/><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"/><title>{title}</title>");
        sb.Append($"<style>body{{margin:0;padding:0;background:#f1f5f9;-webkit-font-smoothing:antialiased;font-family:{F};}}@media only screen and (max-width:600px){{.wrap{{width:100%!important;padding:0 8px!important;}}.g4 td{{display:block!important;width:100%!important;padding:4px 0!important;}}}}</style>");
        sb.Append("</head><body style=\"margin:0;padding:0;background:#f1f5f9;\">");
        sb.Append($"<div style=\"display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;\">{pre}</div>");
        // outer
        sb.Append("<table role=\"presentation\" width=\"100%\" cellspacing=\"0\" cellpadding=\"0\" border=\"0\" style=\"background:#f1f5f9;\">");
        sb.Append("<tr><td align=\"center\" style=\"padding:32px 16px 48px;\">");
        // card
        sb.Append("<table role=\"presentation\" class=\"wrap\" width=\"620\" cellspacing=\"0\" cellpadding=\"0\" border=\"0\" style=\"max-width:620px;width:100%;background:#fff;border-radius:16px;border:1px solid #e2e8f0;\">");
        // accent bar
        sb.Append("<tr><td style=\"height:4px;line-height:4px;font-size:4px;background:linear-gradient(90deg,#2563eb,#7c3aed);\"> </td></tr>");
        // header
        sb.Append("<tr><td style=\"padding:28px 32px 24px;border-bottom:1px solid #f1f5f9;\">");
        sb.Append("<table role=\"presentation\" width=\"100%\" cellspacing=\"0\" cellpadding=\"0\" border=\"0\"><tr>");
        sb.Append($"<td><span style=\"font-size:11px;font-weight:700;color:#2563eb;letter-spacing:0.12em;text-transform:uppercase;font-family:{F};\">{brand}</span></td>");
        sb.Append($"<td align=\"right\"><span style=\"font-size:11px;color:#94a3b8;font-family:{F};\">{genAt}</span></td>");
        sb.Append("</tr></table>");
        sb.Append($"<h1 style=\"margin:18px 0 14px;font-size:22px;font-weight:700;color:#0f172a;line-height:1.3;letter-spacing:-0.02em;font-family:{F};\">{title}</h1>");
        sb.Append("<table role=\"presentation\" cellspacing=\"0\" cellpadding=\"0\" border=\"0\"><tr>");
        sb.Append("<td style=\"background:#eff6ff;border-radius:999px;padding:5px 14px;\">");
        sb.Append($"<span style=\"font-size:12px;font-weight:600;color:#1d4ed8;font-family:{F};\">&#128197;&nbsp;{WebUtility.HtmlEncode(period)}&nbsp;&nbsp;·&nbsp;&nbsp;{WebUtility.HtmlEncode(freq)}</span>");
        sb.Append("</td></tr></table>");
        sb.Append("</td></tr>");
        // content
        sb.Append("<tr><td style=\"padding:4px 32px 36px;\">");
    }

    private static void AppendEmailClose(StringBuilder sb, bool vi)
    {
        var l1 = WebUtility.HtmlEncode(vi ? "Email được gửi tự động bởi XPost Marketing." : "Automatically sent by XPost Marketing.");
        var l2 = WebUtility.HtmlEncode($"© {DateTime.UtcNow.Year} XPost · {DateTime.UtcNow:dd/MM/yyyy HH:mm} UTC");
        sb.Append("</td></tr>");
        sb.Append("<tr><td style=\"padding:18px 32px;background:#f8fafc;border-top:1px solid #f1f5f9;border-radius:0 0 16px 16px;\">");
        sb.Append($"<p style=\"margin:0 0 3px;font-size:11px;color:#64748b;text-align:center;font-family:{F};\">{l1}</p>");
        sb.Append($"<p style=\"margin:0;font-size:11px;color:#94a3b8;text-align:center;font-family:{F};\">{l2}</p>");
        sb.Append("</td></tr></table>");
        sb.Append("</td></tr></table></body></html>");
    }

    private static void AppendSourceHeading(StringBuilder sb, string title, string color, string? subtitle, bool vi)
    {
        var t = WebUtility.HtmlEncode(title);
        sb.Append("<table role=\"presentation\" width=\"100%\" cellspacing=\"0\" cellpadding=\"0\" border=\"0\" style=\"margin-top:30px;\">");
        sb.Append("<tr><td>");
        sb.Append($"<table role=\"presentation\" cellspacing=\"0\" cellpadding=\"0\" border=\"0\"><tr>");
        sb.Append($"<td style=\"width:3px;border-radius:2px;background:{color};\" width=\"3\"> </td>");
        sb.Append($"<td style=\"padding-left:10px;\">");
        sb.Append($"<p style=\"margin:0;font-size:12px;font-weight:700;color:{color};text-transform:uppercase;letter-spacing:0.1em;font-family:{F};\">{t}</p>");
        if (!string.IsNullOrWhiteSpace(subtitle))
            sb.Append($"<p style=\"margin:3px 0 0;font-size:11px;color:#64748b;word-break:break-all;font-family:{F};\">{WebUtility.HtmlEncode(subtitle)}</p>");
        sb.Append("</td></tr></table>");
        sb.Append("</td></tr>");
        sb.Append("<tr><td style=\"height:1px;background:#f1f5f9;font-size:0;line-height:0;padding-top:8px;\"> </td></tr>");
        sb.Append("</table>");
    }

    private static void AppendTableHeading(StringBuilder sb, string title)
    {
        sb.Append($"<p style=\"margin:22px 0 8px;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#475569;font-family:{F};\">{WebUtility.HtmlEncode(title)}</p>");
    }

    private static void AppendMetricsGrid(StringBuilder sb, bool langVi, IReadOnlyList<(string Label, string Value, double? Change, bool InvertChange)> metrics)
    {
        sb.Append("<table role=\"presentation\" class=\"g4\" width=\"100%\" cellspacing=\"0\" cellpadding=\"0\" border=\"0\" style=\"margin:12px 0 4px;\">");
        for (var i = 0; i < metrics.Count; i += 4)
        {
            sb.Append("<tr>");
            for (var col = 0; col < 4; col++)
            {
                var idx = i + col;
                sb.Append("<td width=\"25%\" style=\"width:25%;padding:4px;vertical-align:top;\">");
                if (idx < metrics.Count)
                {
                    var (lbl, val, chg, inv) = metrics[idx];
                    sb.Append("<table role=\"presentation\" width=\"100%\" cellspacing=\"0\" cellpadding=\"0\" border=\"0\" style=\"background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;\">");
                    sb.Append("<tr><td style=\"padding:13px 13px 11px;\">");
                    sb.Append($"<p style=\"margin:0 0 6px;font-size:10px;font-weight:700;color:#64748b;text-transform:uppercase;letter-spacing:0.07em;font-family:{F};\">{WebUtility.HtmlEncode(lbl)}</p>");
                    sb.Append($"<p style=\"margin:0 0 5px;font-size:19px;font-weight:700;color:#0f172a;line-height:1.2;font-family:{F};\">{WebUtility.HtmlEncode(val)}</p>");
                    if (chg.HasValue)
                    {
                        var up  = chg.Value >= 0;
                        var pos = inv ? !up : up;
                        var clr = pos ? "#16a34a" : "#dc2626";
                        var arr = up ? "▲" : "▼";
                        var vs  = WebUtility.HtmlEncode(langVi ? "vs kỳ trước" : "vs prev.");
                        sb.Append($"<p style=\"margin:0;font-size:10px;font-weight:600;color:{clr};font-family:{F};\">{arr} {Math.Abs(chg.Value):P1} <span style=\"color:#94a3b8;font-weight:400;\">{vs}</span></p>");
                    }
                    sb.Append("</td></tr></table>");
                }
                sb.Append("</td>");
            }
            sb.Append("</tr>");
        }
        sb.Append("</table>");
    }

    private static void AppendDataTable(StringBuilder sb, IReadOnlyList<string> headers, IReadOnlyList<string[]> rows, bool wideFirst = true)
    {
        sb.Append("<table role=\"presentation\" width=\"100%\" cellspacing=\"0\" cellpadding=\"0\" border=\"0\" style=\"border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;margin:0 0 16px;\">");
        sb.Append("<thead><tr style=\"background:#f8fafc;\">");
        for (var h = 0; h < headers.Count; h++)
        {
            var align = (h == 0 && wideFirst) ? "left" : "right";
            sb.Append($"<th align=\"{align}\" style=\"padding:9px 13px;border-bottom:1px solid #e2e8f0;font-size:10px;font-weight:700;color:#475569;text-transform:uppercase;letter-spacing:0.07em;white-space:nowrap;font-family:{F};\">{WebUtility.HtmlEncode(headers[h])}</th>");
        }
        sb.Append("</tr></thead><tbody>");
        for (var r = 0; r < rows.Count; r++)
        {
            var bg = r % 2 == 0 ? "#ffffff" : "#f8fafc";
            sb.Append($"<tr style=\"background:{bg};\">");
            for (var c = 0; c < rows[r].Length; c++)
            {
                var align = (c == 0 && wideFirst) ? "left" : "right";
                var color = c == 0 ? "#334155" : "#64748b";
                var fw    = c == 0 ? "500" : "400";
                sb.Append($"<td align=\"{align}\" style=\"padding:8px 13px;border-top:1px solid #f1f5f9;font-size:12px;font-weight:{fw};color:{color};font-family:{F};word-break:break-word;max-width:200px;\">{WebUtility.HtmlEncode(rows[r][c])}</td>");
            }
            sb.Append("</tr>");
        }
        sb.Append("</tbody></table>");
    }

    private static void AppendBarChart(StringBuilder sb, IReadOnlyList<(string Name, long Value, long Total, long Conv)> items, string color, bool langVi)
    {
        var showConv = items.Any(x => x.Conv > 0);
        sb.Append("<table role=\"presentation\" width=\"100%\" cellspacing=\"0\" cellpadding=\"0\" border=\"0\" style=\"margin:0 0 16px;\">");
        foreach (var (name, val, total, conv) in items)
        {
            var pct = total > 0 ? (double)val / total * 100 : 0;
            var bar = Math.Max(1, Math.Min(99, (int)Math.Round(pct)));
            sb.Append("<tr>");
            sb.Append($"<td style=\"width:130px;max-width:130px;padding:5px 8px 5px 0;font-size:11px;color:#334155;font-weight:500;font-family:{F};overflow:hidden;white-space:nowrap;\">{WebUtility.HtmlEncode(name)}</td>");
            sb.Append("<td style=\"padding:5px 6px;\">");
            sb.Append("<table role=\"presentation\" width=\"100%\" cellspacing=\"0\" cellpadding=\"0\" border=\"0\"><tr>");
            sb.Append($"<td width=\"{bar}%\" style=\"background:{color};border-radius:3px;height:8px;font-size:0;line-height:8px;\"> </td>");
            sb.Append($"<td width=\"{100 - bar}%\" style=\"font-size:0;\"> </td>");
            sb.Append("</tr></table></td>");
            sb.Append($"<td align=\"right\" style=\"width:32px;padding:5px 4px;font-size:11px;font-weight:700;color:#0f172a;font-family:{F};white-space:nowrap;\">{(int)Math.Round(pct)}%</td>");
            sb.Append($"<td align=\"right\" style=\"width:58px;padding:5px 0 5px 6px;font-size:11px;color:#64748b;font-family:{F};white-space:nowrap;\">{val:N0}</td>");
            if (showConv)
                sb.Append($"<td align=\"right\" style=\"width:46px;padding:5px 0 5px 6px;font-size:11px;color:#94a3b8;font-family:{F};\">{conv:N0} cv</td>");
            sb.Append("</tr>");
        }
        sb.Append("</table>");
    }

    private static void AppendNote(StringBuilder sb, string text)
    {
        sb.Append($"<p style=\"margin:10px 0;font-size:12px;color:#94a3b8;font-family:{F};\">{WebUtility.HtmlEncode(text)}</p>");
    }

    /// <summary>Returns true if the section key should be included. Null/empty Sections = include all.</summary>
    private static bool HasSection(ReportSchedule schedule, string key)
    {
        if (string.IsNullOrWhiteSpace(schedule.Sections)) return true;
        var enabled = schedule.Sections.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        return enabled.Contains(key, StringComparer.OrdinalIgnoreCase);
    }

    /// <summary>
    /// Kỳ báo cáo khớp <see cref="ReportSchedule.Frequency"/> (theo ngày tại timezone của lịch, không còn mặc định 90 ngày).
    /// DAILY: hôm qua · WEEKLY: 7 ngày gần nhất tính đến hôm qua · MONTHLY: cả tháng dương lịch trước.
    /// </summary>
    private static (DateOnly start, DateOnly end) GetReportPeriodInclusive(ReportSchedule schedule)
    {
        var localToday = GetLocalDateInScheduleTimezone(schedule.Timezone, DateTime.UtcNow);
        var yesterday = localToday.AddDays(-1);
        return (schedule.Frequency?.Trim().ToUpperInvariant()) switch
        {
            "DAILY" => (yesterday, yesterday),
            "WEEKLY" => (yesterday.AddDays(-6), yesterday),
            "MONTHLY" => GetPreviousFullCalendarMonth(localToday),
            _ => (yesterday.AddDays(-6), yesterday)
        };
    }

    private static (DateOnly prevStart, DateOnly prevEnd, DateOnly currStart, DateOnly currEnd) GetVariationComparisonWindows(ReportSchedule schedule)
    {
        var (currStart, currEnd) = GetReportPeriodInclusive(schedule);

        if (string.Equals(schedule.Frequency?.Trim(), "MONTHLY", StringComparison.OrdinalIgnoreCase))
        {
            var prevEnd = currStart.AddDays(-1);
            var prevStart = new DateOnly(prevEnd.Year, prevEnd.Month, 1);
            return (prevStart, prevEnd, currStart, currEnd);
        }

        var len = currEnd.DayNumber - currStart.DayNumber + 1;
        var pEnd = currStart.AddDays(-1);
        var pStart = pEnd.AddDays(-(len - 1));
        return (pStart, pEnd, currStart, currEnd);
    }

    private static DateOnly GetLocalDateInScheduleTimezone(string? timeZoneId, DateTime utcNow)
    {
        try
        {
            var id = string.IsNullOrWhiteSpace(timeZoneId) ? "UTC" : timeZoneId;
            var tz = TimeZoneInfo.FindSystemTimeZoneById(id);
            return DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(utcNow, tz).Date);
        }
        catch (TimeZoneNotFoundException)
        {
            return DateOnly.FromDateTime(utcNow.Date);
        }
    }

    private static (DateOnly start, DateOnly end) GetPreviousFullCalendarMonth(DateOnly localToday)
    {
        var firstOfThisMonth = new DateOnly(localToday.Year, localToday.Month, 1);
        var lastOfPrev = firstOfThisMonth.AddDays(-1);
        var firstOfPrev = new DateOnly(lastOfPrev.Year, lastOfPrev.Month, 1);
        return (firstOfPrev, lastOfPrev);
    }

    private async Task<byte[]> RenderPdfFromHtmlAsync(string html)
    {
        await _browserLock.WaitAsync();
        try
        {
            var fetcher = new BrowserFetcher();
            await fetcher.DownloadAsync();

            await using var browser = await Puppeteer.LaunchAsync(new LaunchOptions
            {
                Headless = true,
                Args = ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"]
            });
            await using var page = await browser.NewPageAsync();
            await page.SetContentAsync(html, new NavigationOptions { WaitUntil = [WaitUntilNavigation.Networkidle0] });

            return await page.PdfDataAsync(new PdfOptions
            {
                Format = PaperFormat.A4,
                PrintBackground = true,
                MarginOptions = new MarginOptions { Top = "20mm", Bottom = "20mm", Left = "15mm", Right = "15mm" }
            });
        }
        finally
        {
            _browserLock.Release();
        }
    }

    private static (int hour, int minute) ParseSendTimeFromCron(string? cron)
    {
        // cron format: "{minute} {hour} ..." — minute is first field, hour is second
        if (string.IsNullOrWhiteSpace(cron)) return (8, 0);
        var parts = cron.Trim().Split(' ');
        int h = parts.Length >= 2 && int.TryParse(parts[1], out var ph) ? Math.Clamp(ph, 0, 23) : 8;
        int m = parts.Length >= 1 && int.TryParse(parts[0], out var pm) ? Math.Clamp(pm, 0, 59) : 0;
        return (h, m);
    }

    private static DateTime ComputeNextRun(ReportSchedule schedule)
    {
        var (h, m) = ParseSendTimeFromCron(schedule.CronExpression);
        var now = DateTime.UtcNow;
        return schedule.Frequency?.ToUpperInvariant() switch
        {
            "WEEKLY"  => ComputeNextWeekly(schedule.DayOfWeek ?? 1, h, m, now),
            "MONTHLY" => ComputeNextMonthly(schedule.DayOfMonth ?? 1, h, m, now),
            _         => now.Date.AddDays(1).AddHours(h).AddMinutes(m)   // DAILY
        };
    }

    private static DateTime ComputeNextWeekly(int isoDow, int h, int m, DateTime now)
    {
        int target    = isoDow == 7 ? 0 : isoDow;
        int today     = (int)now.DayOfWeek;
        int daysUntil = (target - today + 7) % 7;
        if (daysUntil == 0 && (now.Hour > h || (now.Hour == h && now.Minute >= m))) daysUntil = 7;
        return now.Date.AddDays(daysUntil).AddHours(h).AddMinutes(m);
    }

    private static DateTime ComputeNextMonthly(int dom, int h, int m, DateTime now)
    {
        dom = Math.Clamp(dom, 1, 28);
        var candidate = new DateTime(now.Year, now.Month,
            Math.Min(dom, DateTime.DaysInMonth(now.Year, now.Month)), h, m, 0, DateTimeKind.Utc);
        if (candidate <= now) candidate = candidate.AddMonths(1);
        int safeDay = Math.Min(dom, DateTime.DaysInMonth(candidate.Year, candidate.Month));
        return new DateTime(candidate.Year, candidate.Month, safeDay, h, m, 0, DateTimeKind.Utc);
    }
}
