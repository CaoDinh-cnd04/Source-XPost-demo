namespace XPost.Application.DTOs.Marketing;

public class ReportScheduleDto
{
    public Guid Id { get; set; }
    public string Name { get; set; } = null!;
    public string ReportType { get; set; } = null!;
    public string Frequency { get; set; } = null!;
    public int? DayOfWeek { get; set; }
    public int? DayOfMonth { get; set; }
    public int SendHour { get; set; } = 8;
    public int SendMinute { get; set; } = 0;
    public string Timezone { get; set; } = "UTC";
    public string Language { get; set; } = "vi";
    public string Format { get; set; } = "EMAIL";
    public bool OnlyWhenVariation { get; set; }
    public string? Sections { get; set; }
    public string Recipients { get; set; } = null!;
    public bool IsActive { get; set; }
    public DateTime? LastRunAtUtc { get; set; }
    public DateTime? NextRunAtUtc { get; set; }
    public string? GscSiteUrl { get; set; }
    public string? Ga4PropertyName { get; set; }
    public DateTime CreatedAt { get; set; }
}

public class CreateReportScheduleRequest
{
    public string Name { get; set; } = null!;
    public string ReportType { get; set; } = null!;
    public Guid? GscSiteId { get; set; }
    public Guid? Ga4PropertyId { get; set; }
    public string Frequency { get; set; } = null!;
    /// <summary>1=Mon … 7=Sun. Required when Frequency = WEEKLY.</summary>
    public int? DayOfWeek { get; set; }
    /// <summary>1–31. Required when Frequency = MONTHLY.</summary>
    public int? DayOfMonth { get; set; }
    /// <summary>Hour in UTC (0–23) to send the report. Default 8.</summary>
    public int SendHour { get; set; } = 8;
    /// <summary>Minute (0–59) to send the report. Default 0.</summary>
    public int SendMinute { get; set; } = 0;
    /// <summary>IANA timezone, e.g. "Asia/Ho_Chi_Minh".</summary>
    public string Timezone { get; set; } = "UTC";
    /// <summary>vi | en</summary>
    public string Language { get; set; } = "vi";
    /// <summary>EMAIL | PDF | DASHBOARD_LINK</summary>
    public string Format { get; set; } = "EMAIL";
    /// <summary>Chỉ gửi khi sessions thay đổi > 10% so với kỳ trước.</summary>
    public bool OnlyWhenVariation { get; set; } = false;
    /// <summary>Comma-separated section keys. Null = include all.</summary>
    public string? Sections { get; set; }
    public string Recipients { get; set; } = null!;
    public bool IsActive { get; set; } = true;
    /// <summary>Nếu true, gửi lần đầu hôm nay lúc FirstSendLocalHour (theo Timezone).</summary>
    public bool FirstSendToday { get; set; } = false;
    /// <summary>Giờ local (0-23) để gửi lần đầu hôm nay khi FirstSendToday=true.</summary>
    public int? FirstSendLocalHour { get; set; }
    /// <summary>Phút local (0-59) để gửi lần đầu hôm nay khi FirstSendToday=true.</summary>
    public int? FirstSendLocalMinute { get; set; }
}

public class ReportExecutionDto
{
    public Guid Id { get; set; }
    public Guid ReportScheduleId { get; set; }
    public string ScheduleName { get; set; } = null!;
    public DateTime StartedAtUtc { get; set; }
    public DateTime? CompletedAtUtc { get; set; }
    public string Status { get; set; } = null!;
    public string? ErrorMessage { get; set; }
    public int? RecipientsCount { get; set; }
}

/// <summary>Unified item for header notification bell (scheduled reports + alert triggers).</summary>
public class NotificationFeedItemDto
{
    public string Kind { get; set; } = null!; // report | alert
    public Guid Id { get; set; }
    public DateTime AtUtc { get; set; }
    public string Title { get; set; } = null!;
    public string Detail { get; set; } = null!;
    public string? Status { get; set; }
    public Guid? ReportScheduleId { get; set; }
    public Guid? AlertId { get; set; }
    public bool? EmailSent { get; set; }
}
