using XPost.Domain.Common;
using XPost.Domain.Interfaces;

namespace XPost.Domain.Entities;

public class GscUrlIndexRecord : BaseEntity, IMultiTenant
{
    public Guid? TenantId { get; set; }
    public Guid GscSiteId { get; set; }
    public string UrlHash { get; set; } = null!;
    public string InspectionUrl { get; set; } = null!;
    public string CoverageState { get; set; } = null!;
    public string IndexingState { get; set; } = null!;
    public string PageFetchState { get; set; } = null!;
    public string RobotsTxtState { get; set; } = null!;
    public bool IsIndexed { get; set; }
    public string? LastCrawlTime { get; set; }
    public string? CanonicalUrl { get; set; }
    public string? MobileIssuesJson { get; set; }
    public string StatusLabel { get; set; } = null!;
    public string ReasonLabel { get; set; } = null!;
    public DateTime InspectedAtUtc { get; set; }
    public bool IsMonitored { get; set; }
    public DateTime? MonitoredAlertSentAtUtc { get; set; }

    public GscSite GscSite { get; set; } = null!;
}
