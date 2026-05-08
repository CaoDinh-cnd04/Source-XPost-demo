namespace XPost.Application.Interfaces;

public interface IReportService
{
    Task<string> GenerateReportHtmlAsync(Guid scheduleId);
    Task<byte[]> GeneratePdfAsync(Guid scheduleId);
    Task ExecuteScheduledReportAsync(Guid scheduleId);
}
