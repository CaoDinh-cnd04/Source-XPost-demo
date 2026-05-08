using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using XPost.Infrastructure.Jobs;

namespace XPost.WorkerServices.Workers;

/// <summary>
/// Worker kiểm tra và gửi báo cáo định kỳ theo lịch cấu hình.
/// Chạy mỗi 5 phút để đảm bảo báo cáo được gửi đúng giờ.
/// </summary>
public class ReportSchedulerWorker : BackgroundService
{
    private readonly IServiceProvider _services;
    private readonly ILogger<ReportSchedulerWorker> _logger;
    private static readonly TimeSpan Interval = TimeSpan.FromMinutes(5);

    public ReportSchedulerWorker(IServiceProvider services, ILogger<ReportSchedulerWorker> logger)
    {
        _services = services;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        _logger.LogInformation("ReportSchedulerWorker started");

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using var scope = _services.CreateScope();
                await scope.ServiceProvider.GetRequiredService<MarketingJobService>().SendScheduledReportsAsync();
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _logger.LogError(ex, "ReportSchedulerWorker failed");
            }

            await Task.Delay(Interval, stoppingToken);
        }
    }
}
