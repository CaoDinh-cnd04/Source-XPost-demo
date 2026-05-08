namespace XPost.Application.Interfaces;

public interface IAlertService
{
    Task EvaluateAllAlertsAsync();
    Task EvaluateAlertAsync(Guid alertId);
    Task EvaluateMonitoredUrlIndexAlertsAsync();
}
