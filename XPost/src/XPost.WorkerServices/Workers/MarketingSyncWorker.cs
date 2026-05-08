using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using XPost.Infrastructure.Jobs;

namespace XPost.WorkerServices.Workers;

/// <summary>
/// Worker chạy định kỳ đồng bộ GSC và GA4 metrics.
/// Thay thế cho Hangfire khi deploy worker riêng biệt.
/// </summary>
public class MarketingSyncWorker : BackgroundService
{
    private readonly IServiceProvider _services;
    private readonly ILogger<MarketingSyncWorker> _logger;
    private static readonly TimeSpan GscInterval = TimeSpan.FromHours(6);
    private static readonly TimeSpan Ga4Interval = TimeSpan.FromHours(6);

    public MarketingSyncWorker(IServiceProvider services, ILogger<MarketingSyncWorker> logger)
    {
        _services = services;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        _logger.LogInformation("MarketingSyncWorker started");

        // stagger starts để tránh hit API cùng lúc
        await Task.Delay(TimeSpan.FromMinutes(1), stoppingToken);

        var gscTask = RunLoopAsync("GSC Sync", GscInterval,
            async sp => await sp.GetRequiredService<MarketingJobService>().SyncAllGscMetricsAsync(),
            stoppingToken);

        var ga4Task = RunLoopAsync("GA4 Sync", Ga4Interval,
            async sp =>
            {
                await Task.Delay(TimeSpan.FromMinutes(10), stoppingToken);
                await sp.GetRequiredService<MarketingJobService>().SyncAllGa4MetricsAsync();
            },
            stoppingToken);

        await Task.WhenAll(gscTask, ga4Task);
    }

    private async Task RunLoopAsync(string name, TimeSpan interval, Func<IServiceProvider, Task> work, CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            try
            {
                using var scope = _services.CreateScope();
                _logger.LogInformation("{Name} running at {Time}", name, DateTimeOffset.UtcNow);
                await work(scope.ServiceProvider);
                _logger.LogInformation("{Name} completed", name);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _logger.LogError(ex, "{Name} failed", name);
            }

            await Task.Delay(interval, ct);
        }
    }
}
