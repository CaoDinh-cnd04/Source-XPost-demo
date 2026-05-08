using XPost.Domain.Common;
using XPost.Domain.Interfaces;

namespace XPost.Domain.Entities;

public class Ga4Metric : BaseEntity, IMultiTenant
{
    public Guid? TenantId { get; set; }
    public Guid Ga4PropertyId { get; set; }
    public DateOnly Date { get; set; }
    public string? PagePath { get; set; }
    public string? Country { get; set; }
    public string? DeviceCategory { get; set; }
    public string? SessionSource { get; set; }
    public string? SessionMedium { get; set; }
    /// <summary>Acquisition channel (e.g. Organic Search). Breakdown row when set.</summary>
    public string? SessionDefaultChannelGroup { get; set; }
    /// <summary>GA4 event name. Breakdown row when set (with <see cref="EventCount"/> / conversions).</summary>
    public string? EventName { get; set; }
    /// <summary>City dimension breakdown row.</summary>
    public string? City { get; set; }
    /// <summary>Campaign name (sessionCampaignName) breakdown row.</summary>
    public string? SessionCampaignName { get; set; }
    /// <summary>Total event count (GA4 <c>eventCount</c>) for <see cref="EventName"/> rows.</summary>
    public long EventCount { get; set; }
    public long Sessions { get; set; }
    public long Users { get; set; }
    public long NewUsers { get; set; }
    public long PageViews { get; set; }
    public double BounceRate { get; set; }
    public double AvgSessionDuration { get; set; }
    public long EngagedSessions { get; set; }
    /// <summary>GA4 engagement rate (0–1).</summary>
    public double EngagementRate { get; set; }
    public long Conversions { get; set; }

    public Ga4Property Ga4Property { get; set; } = null!;
}
