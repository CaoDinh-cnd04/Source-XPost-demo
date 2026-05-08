using XPost.Domain.Common;
using XPost.Domain.Interfaces;

namespace XPost.Domain.Entities;

public class GscSite : BaseEntity, IMultiTenant
{
    public Guid? TenantId { get; set; }
    public Guid GoogleConnectionId { get; set; }
    public string SiteUrl { get; set; } = null!;
    public string? SiteType { get; set; }
    public string? PermissionLevel { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTime? LastSyncedAtUtc { get; set; }

    public GoogleConnection GoogleConnection { get; set; } = null!;
    public ICollection<GscMetric> Metrics { get; set; } = new List<GscMetric>();
    public ICollection<GscUrlIndexRecord> UrlIndexRecords { get; set; } = new List<GscUrlIndexRecord>();
    public ICollection<GscIndexDailySnapshot> IndexDailySnapshots { get; set; } = new List<GscIndexDailySnapshot>();
}
