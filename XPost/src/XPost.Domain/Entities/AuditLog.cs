using XPost.Domain.Interfaces;

namespace XPost.Domain.Entities;

public class AuditLog : IMultiTenant
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid? TenantId { get; set; }
    public string? UserId { get; set; }
    public string? UserEmail { get; set; }
    public string Action { get; set; } = null!;   // e.g. "report.create", "google.connect"
    public string? EntityType { get; set; }        // e.g. "ReportSchedule"
    public string? EntityId { get; set; }
    public string? Detail { get; set; }            // short human-readable description
    public string? IpAddress { get; set; }
    public DateTime OccurredAtUtc { get; set; } = DateTime.UtcNow;
}
