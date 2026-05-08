using XPost.Domain.Common;
using XPost.Domain.Interfaces;

namespace XPost.Domain.Entities;

public class ReportExecution : BaseEntity, IMultiTenant
{
    public Guid? TenantId { get; set; }
    public Guid ReportScheduleId { get; set; }
    public DateTime StartedAtUtc { get; set; }
    public DateTime? CompletedAtUtc { get; set; }
    public string Status { get; set; } = null!; // RUNNING, COMPLETED, FAILED
    public string? ErrorMessage { get; set; }
    public string? ReportFileUrl { get; set; }
    public int? RecipientsCount { get; set; }

    public ReportSchedule ReportSchedule { get; set; } = null!;
}
