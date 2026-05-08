namespace XPost.Application.DTOs.Marketing;

public class AlertDto
{
    public Guid Id { get; set; }
    public string Name { get; set; } = null!;
    public string MetricType { get; set; } = null!;
    public string Condition { get; set; } = null!;
    public double Threshold { get; set; }
    public string CompareWith { get; set; } = null!;
    public bool IsActive { get; set; }
    public string NotificationEmail { get; set; } = null!;
    public DateTime? LastTriggeredAtUtc { get; set; }
    public string? GscSiteUrl { get; set; }
    public string? Ga4PropertyName { get; set; }
    public DateTime CreatedAt { get; set; }
}

public class CreateAlertRequest
{
    public string Name { get; set; } = null!;
    public string MetricType { get; set; } = null!;
    public Guid? GscSiteId { get; set; }
    public Guid? Ga4PropertyId { get; set; }
    public string Condition { get; set; } = null!;
    public double Threshold { get; set; }
    public string CompareWith { get; set; } = "PREVIOUS_DAY";
    public string NotificationEmail { get; set; } = null!;
    public bool IsActive { get; set; } = true;
}

public class AlertTriggerDto
{
    public Guid Id { get; set; }
    public Guid AlertId { get; set; }
    public string AlertName { get; set; } = null!;
    public DateTime TriggeredAtUtc { get; set; }
    public double CurrentValue { get; set; }
    public double PreviousValue { get; set; }
    public double ChangePercent { get; set; }
    public string Message { get; set; } = null!;
    public bool EmailSent { get; set; }
}
