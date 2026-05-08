using XPost.Domain.Common;
using XPost.Domain.Interfaces;

namespace XPost.Domain.Entities;

public class Alert : BaseEntity, IMultiTenant
{
    public Guid? TenantId { get; set; }
    public string UserId { get; set; } = null!;
    public string Name { get; set; } = null!;
    public string MetricType { get; set; } = null!; // CLICKS, IMPRESSIONS, POSITION, SESSIONS, USERS
    public Guid? GscSiteId { get; set; }
    public Guid? Ga4PropertyId { get; set; }
    public string Condition { get; set; } = null!; // DECREASE_PCT, INCREASE_PCT, BELOW, ABOVE
    public double Threshold { get; set; }
    public string CompareWith { get; set; } = "PREVIOUS_DAY"; // PREVIOUS_DAY, PREVIOUS_WEEK
    public bool IsActive { get; set; } = true;
    public string NotificationEmail { get; set; } = null!;
    public DateTime? LastTriggeredAtUtc { get; set; }

    public ApplicationUser User { get; set; } = null!;
    public GscSite? GscSite { get; set; }
    public Ga4Property? Ga4Property { get; set; }
    public ICollection<AlertTrigger> Triggers { get; set; } = new List<AlertTrigger>();
}
