using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using XPost.Infrastructure.Jobs;

namespace XPost.WorkerServices.Workers;

/// <summary>
/// Worker đánh giá alert biến động (clicks giảm, rank tụt, conversion tụt...).
/// Chạy mỗi 1 giờ sau khi dữ liệu đã được sync.
/// </summary>
public class AlertEvaluatorWorker : BackgroundService
{
    private readonly IServiceProvider _services;
    private readonly ILogger<AlertEvaluatorWorker> _logger;
    private static readonly TimeSpan Interval = TimeSpan.FromHours(1);

    public AlertEvaluatorWorker(IServiceProvider services, ILogger<AlertEvaluatorWorker> logger)
    {
        _services = services;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        _logger.LogInformation("AlertEvaluatorWorker started");

        // Chờ sync chạy trước (7 phút)
        await Task.Delay(TimeSpan.FromMinutes(7), stoppingToken);

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using var scope = _services.CreateScope();
                await scope.ServiceProvider.GetRequiredService<MarketingJobService>().EvaluateAlertsAsync();
                _logger.LogInformation("Alert evaluation completed at {Time}", DateTimeOffset.UtcNow);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _logger.LogError(ex, "AlertEvaluatorWorker failed");
            }

            await Task.Delay(Interval, stoppingToken);
        }
    }
}
