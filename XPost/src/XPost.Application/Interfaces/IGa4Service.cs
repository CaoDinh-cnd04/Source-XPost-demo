using XPost.Application.DTOs.Marketing;

namespace XPost.Application.Interfaces;

public interface IGa4Service
{
    Task<List<Ga4PropertyInfo>> ListPropertiesAsync(string accessToken);
    Task<List<Ga4DataRow>> RunReportAsync(string accessToken, string propertyId, DateOnly startDate, DateOnly endDate, string[] dimensions, string[] metrics, int limit = 1000, bool throwOnFailure = false);
    Task SyncPropertiesAsync(Guid connectionId);
    /// <param name="throwOnFailure">When false (e.g. Hangfire), errors are logged and stored on the property but not thrown.</param>
    Task SyncMetricsAsync(Guid propertyId, DateOnly startDate, DateOnly endDate, bool throwOnFailure = true);
    /// <summary>Property-level daily metrics từ Data API khi DB chưa có bản ghi (vd. Marketing Dashboard).</summary>
    Task<Ga4SummaryDto?> TryGetDashboardSummaryFromApiAsync(Guid propertyId, DateOnly start, DateOnly end, CancellationToken cancellationToken = default);
    Task<Ga4RealtimeData> RunRealtimeReportAsync(string accessToken, string propertyId);
    Task<Ga4FunnelResult> RunFunnelReportAsync(string accessToken, string propertyId, Ga4FunnelRequest request);
}

public record Ga4PropertyInfo(string PropertyId, string PropertyName, string? AccountId, string? AccountName);
public record Ga4DataRow(
    DateOnly? Date,
    string? PagePath,
    string? Country,
    string? DeviceCategory,
    string? SessionSource,
    string? SessionMedium,
    string? SessionDefaultChannelGroup,
    string? EventName,
    string? City,
    string? Campaign,
    long Sessions,
    long Users,
    long NewUsers,
    long PageViews,
    double BounceRate,
    double AvgSessionDuration,
    long Conversions,
    long EngagedSessions,
    double EngagementRate,
    long EventCount);
