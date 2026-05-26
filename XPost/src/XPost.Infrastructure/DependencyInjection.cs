using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.Tokens;
using System.Text;
using XPost.Application.Interfaces;
using XPost.Domain.Entities;
using XPost.Domain.Interfaces;
using Hangfire;
using Hangfire.SqlServer;
using XPost.Infrastructure.BackgroundServices;
using XPost.Infrastructure.Identity;
using XPost.Infrastructure.Jobs;
using XPost.Infrastructure.Persistence;
using XPost.Infrastructure.Persistence.Repositories;
using XPost.Infrastructure.Services;
using XPost.Infrastructure.Social;

namespace XPost.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructureServices(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddDbContext<ApplicationDbContext>(options =>
            options.UseSqlServer(configuration.GetConnectionString("DefaultConnection"),
                builder => builder.MigrationsAssembly(typeof(ApplicationDbContext).Assembly.FullName))
                .ConfigureWarnings(w => w.Ignore(Microsoft.EntityFrameworkCore.Diagnostics.RelationalEventId.PendingModelChangesWarning)));

        services.AddScoped<IUnitOfWork, UnitOfWork>();
        services.AddScoped(typeof(IRepository<>), typeof(Repository<>));
        services.AddMemoryCache();

        // Token encryption (ASP.NET Data Protection)
        services.AddDataProtection();
        services.AddSingleton<ITokenProtectionService, TokenProtectionService>();

        services.AddIdentityCore<ApplicationUser>(options =>
        {
            options.Password.RequireDigit = false;
            options.Password.RequireLowercase = false;
            options.Password.RequireUppercase = false;
            options.Password.RequireNonAlphanumeric = false;
            options.Password.RequiredLength = 6;
        })
            .AddRoles<IdentityRole>()
            .AddEntityFrameworkStores<ApplicationDbContext>()
            .AddSignInManager<SignInManager<ApplicationUser>>()
            .AddDefaultTokenProviders();

        services.AddScoped<IAuthService, Identity.AuthService>();
        
        services.AddHttpContextAccessor();
        services.AddScoped<ICurrentUserService, Services.CurrentUserService>();
        services.AddScoped<IFileService, Services.FileService>();

        services.Configure<Services.EmailSettings>(configuration.GetSection("EmailSettings"));
        services.AddTransient<IEmailService, Services.EmailService>();

        // AI Service (ChatGPT)
        services.AddHttpClient<IAIService, OpenAIService>();

        // Social Publishers
        services.Configure<FacebookSettings>(configuration.GetSection("Facebook"));
        services.Configure<ZaloSettings>(configuration.GetSection("Zalo"));
        services.Configure<TwitterSettings>(configuration.GetSection("Twitter"));
        services.AddScoped<ISocialPublisher, FacebookPublisher>();
        services.AddScoped<ISocialPublisher, InstagramPublisher>();
        services.AddScoped<ISocialPublisher, TelegramPublisher>();
        services.AddScoped<ISocialPublisher, ZaloPublisher>();
        services.AddScoped<ISocialPublisher, TwitterPublisher>();

        // Background Services
        services.AddHostedService<PostPublisherService>();
        services.AddHostedService<KeywordGeneratorService>();

        // Hangfire
        services.AddHangfire(config => config
            .SetDataCompatibilityLevel(CompatibilityLevel.Version_180)
            .UseSimpleAssemblyNameTypeSerializer()
            .UseRecommendedSerializerSettings()
            .UseSqlServerStorage(configuration.GetConnectionString("DefaultConnection"),
                new SqlServerStorageOptions { SchemaName = "Hangfire" }));
        services.AddHangfireServer(opts => { opts.WorkerCount = 2; });

        // Facebook API Service
        services.AddSingleton<SocialAuthorCacheService>();
        services.AddScoped<FacebookApiService>();

        // Marketing Services
        services.AddHttpClient<IGoogleAuthService, GoogleAuthService>();
        services.AddHttpClient<IGscService, GoogleSearchConsoleService>();
        services.AddHttpClient<IGa4Service, GoogleAnalyticsService>();
        services.AddScoped<IReportService, MarketingReportService>();
        services.AddScoped<IAlertService, AlertEvaluatorService>();
        services.AddHttpClient("openai");
        services.AddScoped<IAiInsightService, AiInsightService>();
        services.AddScoped<MarketingJobService>();

        var jwtKey = configuration["Jwt:Key"];
        if (!string.IsNullOrEmpty(jwtKey))
        {
            services.AddAuthentication(options =>
            {
                options.DefaultAuthenticateScheme = JwtBearerDefaults.AuthenticationScheme;
                options.DefaultChallengeScheme = JwtBearerDefaults.AuthenticationScheme;
            })
            .AddJwtBearer(options =>
            {
                options.TokenValidationParameters = new TokenValidationParameters
                {
                    ValidateIssuerSigningKey = true,
                    IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtKey)),
                    ValidateIssuer = true,
                    ValidIssuer = configuration["Jwt:Issuer"],
                    ValidateAudience = true,
                    ValidAudience = configuration["Jwt:Audience"],
                    ValidateLifetime = true,
                    ClockSkew = TimeSpan.FromMinutes(5)
                };
            });
        }

        return services;
    }
}
