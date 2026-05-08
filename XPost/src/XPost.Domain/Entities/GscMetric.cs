using XPost.Domain.Common;
using XPost.Domain.Interfaces;

namespace XPost.Domain.Entities;

public class GscMetric : BaseEntity, IMultiTenant
{
    public Guid? TenantId { get; set; }
    public Guid GscSiteId { get; set; }
    public DateOnly Date { get; set; }
    public string? Query { get; set; }
    public string? Page { get; set; }
    public string? Country { get; set; }
    public string? Device { get; set; }
    public long Clicks { get; set; }
    public long Impressions { get; set; }
    public double Ctr { get; set; }
    public double Position { get; set; }

    public GscSite GscSite { get; set; } = null!;
}
