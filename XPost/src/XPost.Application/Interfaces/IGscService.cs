using XPost.Application.DTOs.Marketing;

namespace XPost.Application.Interfaces;

public interface IGscService
{
    Task<List<GscSiteInfo>> ListSitesAsync(string accessToken);
    Task<List<GscDataRow>> GetSearchAnalyticsAsync(string accessToken, string siteUrl, DateOnly startDate, DateOnly endDate, string[] dimensions, int rowLimit = 1000, string? dataState = null, string type = "web");
    Task SyncSitesAsync(Guid connectionId);
    Task SyncMetricsAsync(Guid siteId, DateOnly startDate, DateOnly endDate);

    /// <summary>
    /// Lấy snapshot ~24h gần nhất từ Google (dimension date+hour, dataState hourly_all) — khớp báo cáo "24 giờ" trên GSC.
    /// </summary>
    /// <param name="searchType">GSC Search Analytics <c>type</c>: web, image, video, news.</param>
    Task<GscSummaryDto?> TryGetRolling24HourSummaryAsync(Guid siteId, string searchType = "web", CancellationToken cancellationToken = default);

    /// <summary>
    /// Đọc Search Analytics trực tiếp từ Google (không qua bảng GscMetrics). Dùng khi chưa sync hoặc DB trống.
    /// </summary>
    /// <param name="searchType">GSC Search Analytics <c>type</c>: web, image, video, news.</param>
    Task<GscSummaryDto?> TryGetSummaryFromApiAsync(Guid siteId, DateOnly start, DateOnly end, string searchType = "web", CancellationToken cancellationToken = default);

    /// <summary>
    /// Search Analytics trực tiếp từ Google cho property đã chọn (token theo site). Dùng khi DB GscMetrics trống.
    /// </summary>
    Task<IReadOnlyList<GscDataRow>> GetSearchAnalyticsForSiteAsync(Guid siteId, DateOnly start, DateOnly end, string[] dimensions, int rowLimit = 25000, string? dataState = "all", string searchType = "web", CancellationToken cancellationToken = default);

    Task<UrlInspectionOutcome> InspectUrlAsync(Guid siteId, string inspectionUrl);
    Task<GscBulkInspectSummary> InspectUrlsBulkAsync(Guid siteId, IReadOnlyList<string> urls, int delayMsBetweenCalls, CancellationToken cancellationToken = default);
    Task RefreshDailyIndexSnapshotAsync(Guid siteId, CancellationToken cancellationToken = default);
    Task<List<SitemapInfo>> ListSitemapsAsync(Guid siteId);
    Task<(bool Ok, string? Error)> SubmitSitemapAsync(Guid siteId, string sitemapUrl);
    Task<bool> DeleteSitemapAsync(Guid siteId, string sitemapUrl);
}

public record GscSiteInfo(string SiteUrl, string SiteType, string PermissionLevel);
public record GscDataRow(DateOnly? Date, string? Query, string? Page, string? Country, string? Device, long Clicks, long Impressions, double Ctr, double Position, int? Hour = null);

public record UrlInspectionResult(
    string InspectionUrl,
    string CoverageState,
    string IndexingState,
    string RobotsTxtState,
    string PageFetchState,
    string? LastCrawlTime,
    bool IsIndexed,
    string? CanonicalUrl,
    string? SitemapLastSubmitted,
    List<string> Issues,
    string? StatusLabel = null,
    string? ReasonLabel = null,
    bool? PreviousIsIndexed = null,
    DateTime? PreviousInspectedAtUtc = null,
    /// <summary>Deep link từ Google URL Inspection API — dùng trực tiếp, không tự ghép id= bằng inspection URL.</summary>
    string? InspectionResultLink = null
);

public record GscBulkInspectItemResult(string Url, bool Ok, UrlInspectionResult? Result, string? Error);

public record GscBulkInspectSummary(int Total, int Succeeded, int Failed, IReadOnlyList<GscBulkInspectItemResult> Results);

/// <summary>Result or a user-facing error (e.g. Google API message, missing scope).</summary>
public record UrlInspectionOutcome(UrlInspectionResult? Result, string? ErrorMessage);

public record SitemapInfo(
    string Path,
    string Type,
    string? LastSubmitted,
    string? LastDownloaded,
    bool IsSitemapsIndex,
    int? PageCount,
    string? Warnings,
    string? Errors
);
