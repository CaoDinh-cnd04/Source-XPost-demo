using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using XPost.Infrastructure;
using XPost.Infrastructure.Jobs;
using XPost.WorkerServices.Workers;

var host = Host.CreateDefaultBuilder(args)
    .UseWindowsService(options =>
    {
        options.ServiceName = "XPost Worker Services";
    })
    .ConfigureServices((ctx, services) =>
    {
        services.AddInfrastructureServices(ctx.Configuration);

        // Đăng ký MarketingJobService để Workers có thể resolve
        services.AddScoped<MarketingJobService>();

        // Các Worker chạy độc lập song song
        services.AddHostedService<TokenRefreshWorker>();
        services.AddHostedService<MarketingSyncWorker>();
        services.AddHostedService<ReportSchedulerWorker>();
        services.AddHostedService<AlertEvaluatorWorker>();
    })
    .Build();

// Migrate DB khi khởi động (tuỳ chọn — bỏ nếu WebAPI đã migrate)
// using (var scope = host.Services.CreateScope())
// {
//     var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
//     await db.Database.MigrateAsync();
// }

await host.RunAsync();
