using XPost.Domain.Common;
using XPost.Domain.Interfaces;

namespace XPost.Domain.Entities;

public class ReportSchedule : BaseEntity, IMultiTenant
{
    public Guid? TenantId { get; set; }
    public string UserId { get; set; } = null!;
    public string Name { get; set; } = null!;
    public string ReportType { get; set; } = null!; // GSC, GA4, COMBINED
    public Guid? GscSiteId { get; set; }
    public Guid? Ga4PropertyId { get; set; }
    public string Frequency { get; set; } = null!; // DAILY, WEEKLY, MONTHLY
    public string CronExpression { get; set; } = "0 8 * * *";
    /// <summary>Chỉ dùng khi Frequency = WEEKLY. 1=Thứ 2, 2=Thứ 3, ..., 7=Chủ nhật.</summary>
    public int? DayOfWeek { get; set; }
    /// <summary>Chỉ dùng khi Frequency = MONTHLY. 1–31.</summary>
    public int? DayOfMonth { get; set; }
    public string Recipients { get; set; } = null!;
    /// <summary>IANA timezone, e.g. "Asia/Ho_Chi_Minh". Used to interpret SendHour locally.</summary>
    public string Timezone { get; set; } = "UTC";
    /// <summary>vi | en</summary>
    public string Language { get; set; } = "vi";
    /// <summary>EMAIL | PDF | DASHBOARD_LINK</summary>
    public string Format { get; set; } = "EMAIL";
    /// <summary>Chỉ gửi khi có biến động lớn (>10% sessions change).</summary>
    public bool OnlyWhenVariation { get; set; } = false;
    /// <summary>Comma-separated section keys to include. Null = all. e.g. "gsc_keywords,gsc_pages,ga4_channels"</summary>
    public string? Sections { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTime? LastRunAtUtc { get; set; }
    public DateTime? NextRunAtUtc { get; set; }

    public ApplicationUser User { get; set; } = null!;
    public GscSite? GscSite { get; set; }
    public Ga4Property? Ga4Property { get; set; }
    public ICollection<ReportExecution> Executions { get; set; } = new List<ReportExecution>();
}
