using XPost.Domain.Common;
using XPost.Domain.Interfaces;

namespace XPost.Domain.Entities;

public class GscIndexDailySnapshot : BaseEntity, IMultiTenant
{
    public Guid? TenantId { get; set; }
    public Guid GscSiteId { get; set; }
    public DateOnly SnapshotDate { get; set; }
    public int IndexedCount { get; set; }
    public int NotIndexedCount { get; set; }
    public int TotalTracked { get; set; }

    public GscSite GscSite { get; set; } = null!;
}
