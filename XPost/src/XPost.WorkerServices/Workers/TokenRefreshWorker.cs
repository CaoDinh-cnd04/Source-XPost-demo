using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using XPost.Infrastructure.Jobs;

namespace XPost.WorkerServices.Workers;

/// <summary>
/// Worker tự động làm mới Google access token trước khi hết hạn.
/// Chạy mỗi 30 phút để đảm bảo token luôn còn hạn.
/// </summary>
public class TokenRefreshWorker : BackgroundService
{
    private readonly IServiceProvider _services;
    private readonly ILogger<TokenRefreshWorker> _logger;
    private static readonly TimeSpan Interval = TimeSpan.FromMinutes(30);

    public TokenRefreshWorker(IServiceProvider services, ILogger<TokenRefreshWorker> logger)
    {
        _services = services;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        _logger.LogInformation("TokenRefreshWorker started");

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using var scope = _services.CreateScope();
                await scope.ServiceProvider.GetRequiredService<MarketingJobService>().RefreshExpiredTokensAsync();
                _logger.LogInformation("Token refresh completed at {Time}", DateTimeOffset.UtcNow);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _logger.LogError(ex, "TokenRefreshWorker failed");
            }

            await Task.Delay(Interval, stoppingToken);
        }
    }
}
