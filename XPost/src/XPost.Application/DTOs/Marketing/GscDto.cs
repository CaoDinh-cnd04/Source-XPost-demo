namespace XPost.Application.DTOs.Marketing;

public class GscSiteDto
{
    public Guid Id { get; set; }
    public Guid GoogleConnectionId { get; set; }
    public string SiteUrl { get; set; } = null!;
    public string? SiteType { get; set; }
    public string? PermissionLevel { get; set; }
    public bool IsActive { get; set; }
    public DateTime? LastSyncedAtUtc { get; set; }
}

public class GscMetricDto
{
    public DateOnly Date { get; set; }
    public string? Query { get; set; }
    public string? Page { get; set; }
    public long Clicks { get; set; }
    public long Impressions { get; set; }
    public double Ctr { get; set; }
    public double Position { get; set; }
}

public class GscSummaryDto
{
    public long TotalClicks { get; set; }
    public long TotalImpressions { get; set; }
    public double AvgCtr { get; set; }
    public double AvgPosition { get; set; }
    public double ClicksChangePct { get; set; }
    public List<GscDailyDto> Daily { get; set; } = new();
    public List<GscMetricDto> TopQueries { get; set; } = new();
    public List<GscMetricDto> TopPages { get; set; } = new();

    /// <summary>Queries whose average position worsened vs the previous period (higher position = worse in GSC).</summary>
    public List<GscQueryRankChangeDto> QueriesDeclining { get; set; } = new();

    /// <summary>Queries with solid impressions but CTR well below site average — title/snippet opportunities.</summary>
    public List<GscCtrOpportunityDto> LowCtrQueries { get; set; } = new();

    /// <summary>URLs with high impressions but low CTR vs site benchmark.</summary>
    public List<GscCtrOpportunityDto> LowCtrPages { get; set; } = new();

    /// <summary>Prioritized actionable hints (declining rank, CTR, thin content signals).</summary>
    public List<GscSeoInsightDto> SeoInsights { get; set; } = new();
}

public class GscQueryRankChangeDto
{
    public string Query { get; set; } = null!;
    public double PreviousAvgPosition { get; set; }
    public double CurrentAvgPosition { get; set; }
    /// <summary>Positive = rank worsened (average position increased).</summary>
    public double PositionWorsenedBy { get; set; }
    public long CurrentClicks { get; set; }
    public long CurrentImpressions { get; set; }
}

public class GscCtrOpportunityDto
{
    public string? Query { get; set; }
    public string? Page { get; set; }
    public long Impressions { get; set; }
    public long Clicks { get; set; }
    public double Ctr { get; set; }
    public double AvgPosition { get; set; }
    /// <summary>Site-wide CTR for the selected period (for context).</summary>
    public double SiteCtrBenchmark { get; set; }
}

public class GscSeoInsightDto
{
    public string Code { get; set; } = null!;
    public string Title { get; set; } = null!;
    public string Detail { get; set; } = null!;
    public string? Query { get; set; }
    public string? Page { get; set; }
    public int Priority { get; set; }
}

public class InspectUrlRequest
{
    public Guid SiteId { get; set; }
    public string InspectionUrl { get; set; } = null!;
}

public class SubmitSitemapRequest
{
    public string SitemapUrl { get; set; } = null!;
}

public class GscDailyDto
{
    public DateOnly Date { get; set; }
    /// <summary>Khi có giá trị, điểm biểu đồ là theo giờ (GSC PT), khớp chế độ ~24h.</summary>
    public int? Hour { get; set; }
    public long Clicks { get; set; }
    public long Impressions { get; set; }
    public double Ctr { get; set; }
    public double Position { get; set; }
}

public class GscIndexOverviewDto
{
    public int TotalTracked { get; set; }
    public int IndexedCount { get; set; }
    public int NotIndexedCount { get; set; }
    public double IndexPercent { get; set; }
    public List<GscIndexDailyPointDto> Daily { get; set; } = new();
    public List<string> Warnings { get; set; } = new();
    public double? IndexPercentYesterday { get; set; }
    public double? IndexPercentChangeVsYesterday { get; set; }

    /// <summary>Luôn gọi API Sitemaps của Google khi tải overview (bổ sung khi chưa có URL Inspection trong DB).</summary>
    public GscIndexOverviewSitemapsLiveDto? SitemapsLive { get; set; }
}

public class GscIndexOverviewSitemapsLiveDto
{
    public DateTime? FetchedAtUtc { get; set; }
    public int SitemapCount { get; set; }
    /// <summary>Tổng trường submitted (web) từ metadata sitemap — có thể trùng URL giữa các sitemap.</summary>
    public int? EstimatedUrlsSubmittedInSitemaps { get; set; }
    public string? Error { get; set; }
}

public class GscIndexDailyPointDto
{
    public DateOnly Date { get; set; }
    public int IndexedCount { get; set; }
    public int NotIndexedCount { get; set; }
    public int TotalTracked { get; set; }
    public double IndexPercent { get; set; }
}

public class GscIndexUrlRowDto
{
    public Guid Id { get; set; }
    public string Url { get; set; } = null!;
    public string Status { get; set; } = null!;
    public string Reason { get; set; } = null!;
    public DateTime LastCheckedUtc { get; set; }
    public bool IsMonitored { get; set; }
    public bool? PreviousIsIndexed { get; set; }
    public DateTime? PreviousCheckedUtc { get; set; }
}

public class GscIndexUrlListDto
{
    public int Total { get; set; }
    public int Page { get; set; }
    public int PageSize { get; set; }
    public List<GscIndexUrlRowDto> Items { get; set; } = new();
}

/// <summary>Tổng hợp lý do “chưa lập chỉ mục” từ bản ghi Inspection trong DB (không phải bảng Coverage đầy đủ của GSC UI).</summary>
public class GscIndexNotIndexedReasonsDto
{
    public List<GscIndexNotIndexedReasonRowDto> Items { get; set; } = new();
}

public class GscIndexNotIndexedReasonRowDto
{
    public string Reason { get; set; } = null!;
    public string Source { get; set; } = null!;
    public string Validation { get; set; } = null!;
    public int PageCount { get; set; }
    /// <summary>Số lần inspection (theo ngày UTC) gần đây; dùng làm sparkline, không bằng export Coverage GSC.</summary>
    public List<int> Trend { get; set; } = new();
}

public class GscIndexReasonDetailDto
{
    public string Reason { get; set; } = null!;
    public string SummaryLine { get; set; } = null!;
    public string? LearnMoreUrl { get; set; }
    public DateTime? FirstDetectedUtc { get; set; }
    public int TotalUrls { get; set; }
    public List<GscIndexReasonDailyPointDto> DailyAffected { get; set; } = new();
    public List<GscIndexReasonAffectedUrlRowDto> Urls { get; set; } = new();
    public int Page { get; set; }
    public int PageSize { get; set; }
    /// <summary>Giải thích giới hạn API (không có “Xác thực khắc phục” như GSC UI).</summary>
    public string ApiNote { get; set; } =
        "Google không công khai API tương đương nút \"Xác thực khắc phục\" trên Search Console. Chỉ có URL Inspection API cho từng URL; nút kiểm tra lại trong app gọi API đó.";
}

public class GscIndexReasonDailyPointDto
{
    public DateOnly Date { get; set; }
    public int AffectedCount { get; set; }
}

public class GscIndexReasonAffectedUrlRowDto
{
    public Guid Id { get; set; }
    public string Url { get; set; } = null!;
    public string? LastCrawlTime { get; set; }
    public DateTime InspectedAtUtc { get; set; }
}

public class BulkInspectUrlsRequest
{
    public Guid SiteId { get; set; }
    public List<string> Urls { get; set; } = new();
    public int DelayMsBetweenCalls { get; set; } = 600;
}

public class SetGscUrlMonitoredRequest
{
    public bool IsMonitored { get; set; }
}

// ─── Brand vs Non-Brand ───────────────────────────────────────────────────────

public class GscBrandAnalysisDto
{
    public long BrandedClicks { get; set; }
    public long BrandedImpressions { get; set; }
    public double BrandedCtr { get; set; }
    public double BrandedAvgPosition { get; set; }
    public long NonBrandedClicks { get; set; }
    public long NonBrandedImpressions { get; set; }
    public double NonBrandedCtr { get; set; }
    public double NonBrandedAvgPosition { get; set; }
    public List<GscMetricDto> TopBrandedQueries { get; set; } = new();
    public List<GscMetricDto> TopNonBrandedQueries { get; set; } = new();
}

// ─── Content Decay ────────────────────────────────────────────────────────────

public class GscContentDecayDto
{
    public List<GscDecayPageDto> DecayingPages { get; set; } = new();
}

public class GscDecayPageDto
{
    public string Page { get; set; } = null!;
    public long CurrentClicks { get; set; }
    public long PreviousClicks { get; set; }
    public double ClicksChangePct { get; set; }
    public long CurrentImpressions { get; set; }
    public double CurrentAvgPosition { get; set; }
}

// ─── Keyword Cannibalization ──────────────────────────────────────────────────

public class GscCannibalizationDto
{
    public List<GscCannibalizationGroupDto> Groups { get; set; } = new();
}

public class GscCannibalizationGroupDto
{
    public string Query { get; set; } = null!;
    public long TotalImpressions { get; set; }
    public long TotalClicks { get; set; }
    public List<GscCannibalizationUrlDto> CompetingUrls { get; set; } = new();
}

public class GscCannibalizationUrlDto
{
    public string Page { get; set; } = null!;
    public long Impressions { get; set; }
    public long Clicks { get; set; }
    public double AvgPosition { get; set; }
}
