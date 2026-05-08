namespace XPost.Application.DTOs.Marketing;

public class Ga4PropertyDto
{
    public Guid Id { get; set; }
    public Guid GoogleConnectionId { get; set; }
    public string PropertyId { get; set; } = null!;
    public string PropertyName { get; set; } = null!;
    public string? AccountName { get; set; }
    public bool IsActive { get; set; }
    public DateTime? LastSyncedAtUtc { get; set; }
    public DateTime? LastSyncErrorAtUtc { get; set; }
    public string? LastSyncErrorMessage { get; set; }
}

/// <summary>GA4 sync module toggles for the current tenant (quota control).</summary>
public class Ga4TenantSyncModulesDto
{
    public bool Acquisition { get; set; } = true;
    public bool Engagement { get; set; } = true;
    public bool Events { get; set; } = true;
}

public class Ga4SummaryDto
{
    public long TotalSessions { get; set; }
    public long TotalUsers { get; set; }
    public long TotalNewUsers { get; set; }
    public long TotalPageViews { get; set; }
    public long TotalConversions { get; set; }
    public long TotalEngagedSessions { get; set; }
    /// <summary>Average daily engagement rate (0–1).</summary>
    public double AvgEngagementRate { get; set; }
    /// <summary>Conversions / sessions in the selected period (0–1).</summary>
    public double SessionConversionRate { get; set; }
    public double AvgBounceRate { get; set; }
    public double SessionsChangePct { get; set; }
    public double NewUsersChangePct { get; set; }
    public double ConversionsChangePct { get; set; }
    /// <summary>Engaged sessions vs previous period of same length (%).</summary>
    public double EngagedSessionsChangePct { get; set; }
    /// <summary>Avg engagement rate vs previous period (% change of rate).</summary>
    public double EngagementRateChangePct { get; set; }
    public DateTime? LastSyncedAtUtc { get; set; }
    public DateTime? LastSyncErrorAtUtc { get; set; }
    public string? LastSyncErrorMessage { get; set; }
    /// <summary>First day of the comparison period immediately before the selected range (inclusive).</summary>
    public DateOnly? PreviousPeriodStart { get; set; }
    /// <summary>Last day of the comparison period (inclusive).</summary>
    public DateOnly? PreviousPeriodEnd { get; set; }
    public List<Ga4DailyDto> Daily { get; set; } = new();
    /// <summary>Property-level daily rows for the previous period (same length as selected range).</summary>
    public List<Ga4DailyDto> PreviousDaily { get; set; } = new();
    public List<Ga4PageDto> TopPages { get; set; } = new();
    public List<Ga4SourceDto> TopSources { get; set; } = new();
    public List<Ga4ChannelDto> TopChannels { get; set; } = new();
    public List<Ga4CountryDto> TopCountries { get; set; } = new();
    public List<Ga4CityDto> TopCities { get; set; } = new();
    public List<Ga4DeviceDto> TopDevices { get; set; } = new();
    public List<Ga4EventDto> TopEvents { get; set; } = new();
    public List<Ga4CampaignDto> TopCampaigns { get; set; } = new();
}

public class Ga4EventDto
{
    public string EventName { get; set; } = null!;
    public long EventCount { get; set; }
    public long KeyEvents { get; set; }
}

public class Ga4DailyDto
{
    public DateOnly Date { get; set; }
    public long Sessions { get; set; }
    public long Users { get; set; }
    public long PageViews { get; set; }
    public long Conversions { get; set; }
    public long EngagedSessions { get; set; }
    public double EngagementRate { get; set; }
    public double BounceRate { get; set; }
}

public class Ga4PageDto
{
    public string PagePath { get; set; } = null!;
    public long PageViews { get; set; }
    public long Sessions { get; set; }
    public long Users { get; set; }
    public long Conversions { get; set; }
    public double AvgSessionDuration { get; set; }
    public double BounceRate { get; set; }
}

public class Ga4SourceDto
{
    public string Source { get; set; } = null!;
    public string Medium { get; set; } = null!;
    public long Sessions { get; set; }
    public long Conversions { get; set; }
}

public class Ga4ChannelDto
{
    public string Channel { get; set; } = null!;
    public long Sessions { get; set; }
    public long Conversions { get; set; }
}

public class Ga4CountryDto
{
    public string Country { get; set; } = null!;
    public long Sessions { get; set; }
    public long Conversions { get; set; }
}

public class Ga4DeviceDto
{
    public string Device { get; set; } = null!;
    public long Sessions { get; set; }
    public long Conversions { get; set; }
}

public class Ga4CityDto
{
    public string City { get; set; } = null!;
    public long Sessions { get; set; }
    public long Conversions { get; set; }
}

public class Ga4CampaignDto
{
    public string Campaign { get; set; } = null!;
    public long Sessions { get; set; }
    public long Conversions { get; set; }
}

// ─── Realtime ────────────────────────────────────────────────────────────────

public class Ga4RealtimeData
{
    /// <summary>Số user active trong 30 phút qua.</summary>
    public int ActiveUsers { get; set; }
    /// <summary>Số user active trong 5 phút qua.</summary>
    public int ActiveUsersLast5Min { get; set; }
    /// <summary>Người dùng theo từng phút (0 = phút hiện tại, 29 = 29 phút trước).</summary>
    public List<Ga4RealtimeMinuteDto> UsersPerMinute { get; set; } = new();
    public List<Ga4RealtimePageDto> TopPages { get; set; } = new();
    public List<Ga4RealtimePageTitleDto> TopPageTitles { get; set; } = new();
    public List<Ga4RealtimeSourceDto> TopSources { get; set; } = new();
    public List<Ga4RealtimeCountryDto> TopCountries { get; set; } = new();
    public List<Ga4RealtimeDeviceDto> TopDevices { get; set; } = new();
}

public class Ga4RealtimeMinuteDto
{
    public int MinutesAgo { get; set; }
    public int ActiveUsers { get; set; }
}

public class Ga4RealtimePageDto
{
    public string PagePath { get; set; } = null!;
    public int ActiveUsers { get; set; }
}

public class Ga4RealtimePageTitleDto
{
    public string PageTitle { get; set; } = null!;
    public string PagePath { get; set; } = null!;
    public int ScreenPageViews { get; set; }
}

public class Ga4RealtimeSourceDto
{
    public string Source { get; set; } = null!;
    public string Medium { get; set; } = null!;
    public int ActiveUsers { get; set; }
}

public class Ga4RealtimeCountryDto
{
    public string Country { get; set; } = null!;
    public int ActiveUsers { get; set; }
}

public class Ga4RealtimeDeviceDto
{
    public string DeviceCategory { get; set; } = null!;
    public int ActiveUsers { get; set; }
}

// ─── Funnel ──────────────────────────────────────────────────────────────────

public class Ga4FunnelRequest
{
    /// <summary>Tên funnel hiển thị, ví dụ: "Ecommerce", "Lead Form", "Landing Page".</summary>
    public string FunnelName { get; set; } = null!;
    public DateOnly StartDate { get; set; }
    public DateOnly EndDate { get; set; }
    /// <summary>Danh sách các bước funnel theo thứ tự.</summary>
    public List<Ga4FunnelStep> Steps { get; set; } = new();
}

public class Ga4FunnelStep
{
    public string Name { get; set; } = null!;
    /// <summary>Tên event GA4, ví dụ: "view_item", "add_to_cart", "begin_checkout", "purchase".</summary>
    public string EventName { get; set; } = null!;
}

public class Ga4FunnelResult
{
    public string FunnelName { get; set; } = null!;
    public DateOnly StartDate { get; set; }
    public DateOnly EndDate { get; set; }
    public List<Ga4FunnelStepResult> Steps { get; set; } = new();
}

public class Ga4FunnelStepResult
{
    public string Name { get; set; } = null!;
    public string EventName { get; set; } = null!;
    public long EventCount { get; set; }
    /// <summary>Tỷ lệ so với bước đầu tiên (0–1).</summary>
    public double RateFromFirst { get; set; }
    /// <summary>Tỷ lệ so với bước trước liền kề (0–1).</summary>
    public double RateFromPrevious { get; set; }
    /// <summary>Số user rời bỏ từ bước trước xuống bước này.</summary>
    public long DroppedFromPrevious { get; set; }
}
