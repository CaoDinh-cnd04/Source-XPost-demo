using XPost.Domain.Common;
using XPost.Domain.Interfaces;

namespace XPost.Domain.Entities;

public class Ga4Property : BaseEntity, IMultiTenant
{
    public Guid? TenantId { get; set; }
    public Guid GoogleConnectionId { get; set; }
    public string PropertyId { get; set; } = null!;
    public string PropertyName { get; set; } = null!;
    public string? AccountId { get; set; }
    public string? AccountName { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTime? LastSyncedAtUtc { get; set; }
    public DateTime? LastSyncErrorAtUtc { get; set; }
    public string? LastSyncErrorMessage { get; set; }

    public GoogleConnection GoogleConnection { get; set; } = null!;
    public ICollection<Ga4Metric> Metrics { get; set; } = new List<Ga4Metric>();
}
