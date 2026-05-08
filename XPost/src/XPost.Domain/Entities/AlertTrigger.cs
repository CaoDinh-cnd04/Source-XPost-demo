using XPost.Domain.Common;
using XPost.Domain.Interfaces;

namespace XPost.Domain.Entities;

public class AlertTrigger : BaseEntity, IMultiTenant
{
    public Guid? TenantId { get; set; }
    public Guid AlertId { get; set; }
    public DateTime TriggeredAtUtc { get; set; }
    public double CurrentValue { get; set; }
    public double PreviousValue { get; set; }
    public double ChangePercent { get; set; }
    public string Message { get; set; } = null!;
    public bool EmailSent { get; set; }

    public Alert Alert { get; set; } = null!;
}
