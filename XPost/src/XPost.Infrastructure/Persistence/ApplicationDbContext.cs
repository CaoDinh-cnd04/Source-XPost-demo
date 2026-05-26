using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using XPost.Application.Interfaces;
using XPost.Domain.Entities;
using XPost.Domain.Interfaces;

namespace XPost.Infrastructure.Persistence;

public class ApplicationDbContext : IdentityDbContext<ApplicationUser, IdentityRole, string>
{
    private readonly ICurrentUserService _currentUserService;

    public ApplicationDbContext(
        DbContextOptions<ApplicationDbContext> options,
        ICurrentUserService currentUserService) : base(options)
    {
        _currentUserService = currentUserService;
    }

    public Guid? CurrentTenantId 
    {
        get 
        {
            if (Guid.TryParse(_currentUserService.TenantId, out var tenantId))
                return tenantId;
            return null;
        }
    }

    public DbSet<Category> Categories { get; set; } = null!;
    public DbSet<Tenant> Tenants { get; set; } = null!;
    public DbSet<Tag> Tags { get; set; } = null!;
    public DbSet<Post> Posts { get; set; } = null!;
    public DbSet<PostProduct> PostProducts { get; set; } = null!;
    public DbSet<PostMedia> PostMedias { get; set; } = null!;
    public DbSet<PostTag> PostTags { get; set; } = null!;
    public DbSet<SocialAccount> SocialAccounts { get; set; } = null!;
    public DbSet<PostTarget> PostTargets { get; set; } = null!;
    public DbSet<PostLog> PostLogs { get; set; } = null!;
    public DbSet<Keyword> Keywords { get; set; } = null!;
    public DbSet<GoogleConnection> GoogleConnections { get; set; } = null!;
    public DbSet<GscSite> GscSites { get; set; } = null!;
    public DbSet<GscMetric> GscMetrics { get; set; } = null!;
    public DbSet<Ga4Property> Ga4Properties { get; set; } = null!;
    public DbSet<Ga4Metric> Ga4Metrics { get; set; } = null!;
    public DbSet<ReportSchedule> ReportSchedules { get; set; } = null!;
    public DbSet<ReportExecution> ReportExecutions { get; set; } = null!;
    public DbSet<Alert> Alerts { get; set; } = null!;
    public DbSet<AlertTrigger> AlertTriggers { get; set; } = null!;
    public DbSet<GscUrlIndexRecord> GscUrlIndexRecords { get; set; } = null!;
    public DbSet<GscIndexDailySnapshot> GscIndexDailySnapshots { get; set; } = null!;
    public DbSet<GscUrlIndexHistory> GscUrlIndexHistories { get; set; } = null!;
    public DbSet<AuditLog> AuditLogs { get; set; } = null!;
    public DbSet<AutoReplyRule> AutoReplyRules { get; set; } = null!;
    public DbSet<FacebookPostSnapshot> FacebookPostSnapshots { get; set; } = null!;
    public DbSet<FacebookPostInsightHistory> FacebookPostInsightHistories { get; set; } = null!;


    protected override void OnConfiguring(DbContextOptionsBuilder optionsBuilder)
    {
        optionsBuilder.ConfigureWarnings(w => w.Ignore(RelationalEventId.PendingModelChangesWarning));
    }

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);

        // Global Query Filters
        builder.Entity<ApplicationUser>().HasQueryFilter(e => !CurrentTenantId.HasValue || e.TenantId == CurrentTenantId);
        builder.Entity<Category>().HasQueryFilter(e => !CurrentTenantId.HasValue || e.TenantId == CurrentTenantId);
        builder.Entity<Post>().HasQueryFilter(e => !CurrentTenantId.HasValue || e.TenantId == CurrentTenantId);
        builder.Entity<SocialAccount>().HasQueryFilter(e => !CurrentTenantId.HasValue || e.TenantId == CurrentTenantId);
        builder.Entity<Keyword>().HasQueryFilter(e => !CurrentTenantId.HasValue || e.TenantId == CurrentTenantId);
        builder.Entity<GoogleConnection>().HasQueryFilter(e => !CurrentTenantId.HasValue || e.TenantId == CurrentTenantId);
        builder.Entity<GscSite>().HasQueryFilter(e => !CurrentTenantId.HasValue || e.TenantId == CurrentTenantId);
        builder.Entity<Ga4Property>().HasQueryFilter(e => !CurrentTenantId.HasValue || e.TenantId == CurrentTenantId);
        builder.Entity<ReportSchedule>().HasQueryFilter(e => !CurrentTenantId.HasValue || e.TenantId == CurrentTenantId);
        builder.Entity<Alert>().HasQueryFilter(e => !CurrentTenantId.HasValue || e.TenantId == CurrentTenantId);
        builder.Entity<GscUrlIndexRecord>().HasQueryFilter(e => !CurrentTenantId.HasValue || e.TenantId == CurrentTenantId);
        builder.Entity<GscIndexDailySnapshot>().HasQueryFilter(e => !CurrentTenantId.HasValue || e.TenantId == CurrentTenantId);
        builder.Entity<GscUrlIndexHistory>().HasQueryFilter(e => !CurrentTenantId.HasValue || e.TenantId == CurrentTenantId);
        builder.Entity<AutoReplyRule>().HasQueryFilter(e => !CurrentTenantId.HasValue || e.TenantId == CurrentTenantId);
        builder.Entity<FacebookPostSnapshot>().HasQueryFilter(e => !CurrentTenantId.HasValue || e.TenantId == CurrentTenantId);
        builder.Entity<FacebookPostInsightHistory>().HasQueryFilter(e => !CurrentTenantId.HasValue || e.TenantId == CurrentTenantId);


        // ApplicationUser
        builder.Entity<ApplicationUser>(entity =>
        {
            entity.Property(e => e.EmailConfirmed).HasDefaultValue(false);
            entity.Property(e => e.PhoneNumberConfirmed).HasDefaultValue(false);
            entity.Property(e => e.TwoFactorEnabled).HasDefaultValue(false);
            entity.Property(e => e.LockoutEnabled).HasDefaultValue(true);
            entity.Property(e => e.AccessFailedCount).HasDefaultValue(0);
            entity.Property(e => e.IsActive).HasDefaultValue(true);
            entity.Property(e => e.CreatedAtUtc).HasDefaultValueSql("sysutcdatetime()");
            entity.Property(e => e.FirstName).HasColumnName("FisrtName").HasMaxLength(250);
            entity.Property(e => e.LastName).HasMaxLength(250);
            entity.Property(e => e.FullName).HasMaxLength(200);
        });

        // Tenant
        builder.Entity<Tenant>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.UpdatedAt).HasColumnName("LastModifiedAt");
            entity.Property(e => e.Ga4SyncModuleAcquisition).HasDefaultValue(true);
            entity.Property(e => e.Ga4SyncModuleEngagement).HasDefaultValue(true);
            entity.Property(e => e.Ga4SyncModuleEvents).HasDefaultValue(true);
        });

        // Category
        builder.Entity<Category>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Id).HasDefaultValueSql("newid()");
            entity.Property(e => e.IsActive).HasDefaultValue(true);
            entity.Property(e => e.SortOrder).HasDefaultValue(0);
            entity.Property(e => e.CreatedAt).HasDefaultValueSql("sysutcdatetime()");

            entity.HasOne(e => e.Parent)
                .WithMany(e => e.Children)
                .HasForeignKey(e => e.ParentId);
        });

        // Tag
        builder.Entity<Tag>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Id).HasDefaultValueSql("newid()");
            entity.Property(e => e.IsActive).HasDefaultValue(true);
            entity.Property(e => e.CreatedAt).HasDefaultValueSql("sysutcdatetime()");
        });

        // SocialAccount
        builder.Entity<SocialAccount>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Id).HasDefaultValueSql("newid()");
            entity.Property(e => e.IsActive).HasDefaultValue(true);
            entity.HasOne(e => e.User)
                .WithMany(u => u.SocialAccounts)
                .HasForeignKey(e => e.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        // Post
        builder.Entity<Post>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Id).HasDefaultValueSql("newid()");
            entity.Property(e => e.Ref_ID).HasDefaultValue(0);
            entity.Property(e => e.PostType).HasDefaultValue(0);
            entity.Property(e => e.IsFeatured).HasDefaultValue(false);
            entity.Property(e => e.IsPinned).HasDefaultValue(false);
            entity.Property(e => e.AllowComment).HasDefaultValue(true);
            entity.Property(e => e.ViewCount).HasDefaultValue(0);
            entity.Property(e => e.ShareCount).HasDefaultValue(0);
            entity.Property(e => e.CreatedAt).HasDefaultValueSql("sysutcdatetime()");

            entity.HasOne(p => p.User)
                .WithMany(u => u.Posts)
                .HasForeignKey(p => p.UserId)
                .OnDelete(DeleteBehavior.Cascade); // Adjust if needed based on the old schema
        });

        // PostTag (Many-to-Many)
        builder.Entity<PostTag>(entity =>
        {
            entity.HasKey(pt => new { pt.PostId, pt.TagId });
            
            entity.HasOne(pt => pt.Post)
                .WithMany(p => p.PostTags)
                .HasForeignKey(pt => pt.PostId)
                .OnDelete(DeleteBehavior.Cascade);
                
            entity.HasOne(pt => pt.Tag)
                .WithMany(t => t.PostTags)
                .HasForeignKey(pt => pt.TagId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        // PostProduct
        builder.Entity<PostProduct>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Id).HasDefaultValueSql("newid()");
            entity.HasOne(e => e.Post)
                .WithMany(p => p.PostProducts)
                .HasForeignKey(e => e.PostId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        // PostMedia
        builder.Entity<PostMedia>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Id).HasDefaultValueSql("newid()");
            entity.Property(e => e.SortOrder).HasDefaultValue(0);
            entity.Property(e => e.IsMain).HasDefaultValue(false);
            entity.Property(e => e.CreatedAt).HasDefaultValueSql("sysutcdatetime()");

            entity.HasOne(e => e.Post)
                .WithMany(p => p.PostMedias)
                .HasForeignKey(e => e.PostId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        // PostTarget
        builder.Entity<PostTarget>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Id).HasDefaultValueSql("newid()");
            entity.Property(e => e.RetryCount).HasDefaultValue(0);
            entity.Property(e => e.IsProcessing).HasDefaultValue(false);
            
            entity.HasOne(e => e.Post)
                .WithMany(p => p.PostTargets)
                .HasForeignKey(e => e.PostId)
                .OnDelete(DeleteBehavior.Cascade);
                
            entity.HasOne(e => e.SocialAccount)
                .WithMany(sa => sa.PostTargets)
                .HasForeignKey(e => e.SocialAccountId)
                .OnDelete(DeleteBehavior.NoAction);
        });

        builder.Entity<FacebookPostSnapshot>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Id).HasDefaultValueSql("newid()");
            entity.Property(e => e.PageId).HasMaxLength(128);
            entity.Property(e => e.FacebookPostId).HasMaxLength(128);
            entity.Property(e => e.Permalink).HasMaxLength(2048);
            entity.Property(e => e.FullPicture).HasMaxLength(2048);
            entity.Property(e => e.EstimatedEarnings).HasPrecision(18, 2);
            entity.HasIndex(e => new { e.SocialAccountId, e.FacebookPostId }).IsUnique();
            entity.HasOne(e => e.SocialAccount)
                .WithMany()
                .HasForeignKey(e => e.SocialAccountId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<FacebookPostInsightHistory>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Id).HasDefaultValueSql("newid()");
            entity.Property(e => e.FacebookPostId).HasMaxLength(128);
            entity.HasIndex(e => new { e.SocialAccountId, e.FacebookPostId, e.RecordDate }).IsUnique();
            entity.HasOne(e => e.SocialAccount)
                .WithMany()
                .HasForeignKey(e => e.SocialAccountId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        // PostLog
        builder.Entity<PostLog>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Id).HasDefaultValueSql("newid()");
            entity.Property(e => e.RetryCount).HasDefaultValue(0);
            entity.Property(e => e.CreatedAt).HasDefaultValueSql("sysutcdatetime()");
            entity.Ignore(e => e.UpdatedAt);
            
            entity.HasOne(e => e.PostTarget)
                .WithMany(pt => pt.PostLogs)
                .HasForeignKey(e => e.PostTargetId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        // Keyword
        builder.Entity<Keyword>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Id).HasDefaultValueSql("newid()");
            entity.Property(e => e.CreatedAt).HasColumnName("CreatedAtUtc").HasDefaultValueSql("sysutcdatetime()");
            entity.Property(e => e.UpdatedAt).HasColumnName("UpdatedAtUtc");

            entity.HasOne(e => e.LastPost)
                .WithMany()
                .HasForeignKey(e => e.LastPostId)
                .OnDelete(DeleteBehavior.SetNull);
        });

        // GoogleConnection
        builder.Entity<GoogleConnection>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Id).HasDefaultValueSql("newid()");
            entity.Property(e => e.CreatedAt).HasDefaultValueSql("sysutcdatetime()");
            entity.HasOne(e => e.User).WithMany().HasForeignKey(e => e.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        // GscSite
        builder.Entity<GscSite>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Id).HasDefaultValueSql("newid()");
            entity.Property(e => e.IsActive).HasDefaultValue(true);
            entity.Property(e => e.CreatedAt).HasDefaultValueSql("sysutcdatetime()");
            entity.HasOne(e => e.GoogleConnection).WithMany(c => c.GscSites).HasForeignKey(e => e.GoogleConnectionId).OnDelete(DeleteBehavior.Cascade);
        });

        // GscMetric
        builder.Entity<GscMetric>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Id).HasDefaultValueSql("newid()");
            entity.Property(e => e.CreatedAt).HasDefaultValueSql("sysutcdatetime()");
            entity.HasIndex(e => new { e.GscSiteId, e.Date });
            entity.HasOne(e => e.GscSite).WithMany(s => s.Metrics).HasForeignKey(e => e.GscSiteId).OnDelete(DeleteBehavior.Cascade);
        });

        // GscUrlIndexRecord
        builder.Entity<GscUrlIndexRecord>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Id).HasDefaultValueSql("newid()");
            entity.Property(e => e.UrlHash).HasMaxLength(64);
            entity.Property(e => e.InspectionUrl).HasMaxLength(2048);
            entity.Property(e => e.CoverageState).HasMaxLength(500);
            entity.Property(e => e.IndexingState).HasMaxLength(200);
            entity.Property(e => e.PageFetchState).HasMaxLength(200);
            entity.Property(e => e.RobotsTxtState).HasMaxLength(200);
            entity.Property(e => e.StatusLabel).HasMaxLength(100);
            entity.Property(e => e.ReasonLabel).HasMaxLength(500);
            entity.Property(e => e.CreatedAt).HasDefaultValueSql("sysutcdatetime()");
            entity.HasIndex(e => new { e.GscSiteId, e.UrlHash }).IsUnique();
            entity.HasOne(e => e.GscSite).WithMany(s => s.UrlIndexRecords).HasForeignKey(e => e.GscSiteId).OnDelete(DeleteBehavior.Cascade);
        });

        // GscIndexDailySnapshot
        builder.Entity<GscIndexDailySnapshot>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Id).HasDefaultValueSql("newid()");
            entity.Property(e => e.CreatedAt).HasDefaultValueSql("sysutcdatetime()");
            entity.HasIndex(e => new { e.GscSiteId, e.SnapshotDate }).IsUnique();
            entity.HasOne(e => e.GscSite).WithMany(s => s.IndexDailySnapshots).HasForeignKey(e => e.GscSiteId).OnDelete(DeleteBehavior.Cascade);
        });

        // GscUrlIndexHistory
        builder.Entity<GscUrlIndexHistory>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Id).HasDefaultValueSql("newid()");
            entity.Property(e => e.UrlHash).HasMaxLength(64);
            entity.Property(e => e.InspectionUrl).HasMaxLength(2048);
            entity.Property(e => e.StatusLabel).HasMaxLength(100);
            entity.Property(e => e.ReasonLabel).HasMaxLength(500);
            entity.Property(e => e.CoverageState).HasMaxLength(500);
            entity.Property(e => e.IndexingState).HasMaxLength(200);
            entity.Property(e => e.PageFetchState).HasMaxLength(200);
            entity.Property(e => e.CreatedAt).HasDefaultValueSql("sysutcdatetime()");
            entity.HasIndex(e => new { e.GscSiteId, e.UrlHash, e.InspectedAtUtc });
            entity.HasOne(e => e.GscSite).WithMany().HasForeignKey(e => e.GscSiteId).OnDelete(DeleteBehavior.Cascade);
        });

        // Ga4Property
        builder.Entity<Ga4Property>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Id).HasDefaultValueSql("newid()");
            entity.Property(e => e.IsActive).HasDefaultValue(true);
            entity.Property(e => e.CreatedAt).HasDefaultValueSql("sysutcdatetime()");
            entity.Property(e => e.LastSyncErrorMessage).HasMaxLength(2000);
            entity.HasOne(e => e.GoogleConnection).WithMany(c => c.Ga4Properties).HasForeignKey(e => e.GoogleConnectionId).OnDelete(DeleteBehavior.Cascade);
        });

        // Ga4Metric
        builder.Entity<Ga4Metric>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Id).HasDefaultValueSql("newid()");
            entity.Property(e => e.CreatedAt).HasDefaultValueSql("sysutcdatetime()");
            entity.Property(e => e.SessionDefaultChannelGroup).HasMaxLength(128);
            entity.Property(e => e.EventName).HasMaxLength(256);
            entity.HasIndex(e => new { e.Ga4PropertyId, e.Date });
            entity.HasOne(e => e.Ga4Property).WithMany(p => p.Metrics).HasForeignKey(e => e.Ga4PropertyId).OnDelete(DeleteBehavior.Cascade);
        });

        // ReportSchedule
        builder.Entity<ReportSchedule>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Id).HasDefaultValueSql("newid()");
            entity.Property(e => e.IsActive).HasDefaultValue(true);
            entity.Property(e => e.CronExpression).HasDefaultValue("0 8 * * *");
            entity.Property(e => e.CreatedAt).HasDefaultValueSql("sysutcdatetime()");
            entity.HasOne(e => e.User).WithMany().HasForeignKey(e => e.UserId).OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(e => e.GscSite).WithMany().HasForeignKey(e => e.GscSiteId).OnDelete(DeleteBehavior.SetNull);
            entity.HasOne(e => e.Ga4Property).WithMany().HasForeignKey(e => e.Ga4PropertyId).OnDelete(DeleteBehavior.SetNull);
        });

        // ReportExecution
        builder.Entity<ReportExecution>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Id).HasDefaultValueSql("newid()");
            entity.Property(e => e.CreatedAt).HasDefaultValueSql("sysutcdatetime()");
            entity.HasOne(e => e.ReportSchedule).WithMany(r => r.Executions).HasForeignKey(e => e.ReportScheduleId).OnDelete(DeleteBehavior.Cascade);
        });

        // Alert
        builder.Entity<Alert>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Id).HasDefaultValueSql("newid()");
            entity.Property(e => e.IsActive).HasDefaultValue(true);
            entity.Property(e => e.Threshold).HasDefaultValue(0.0);
            entity.Property(e => e.CompareWith).HasDefaultValue("PREVIOUS_DAY");
            entity.Property(e => e.CreatedAt).HasDefaultValueSql("sysutcdatetime()");
            entity.HasOne(e => e.User).WithMany().HasForeignKey(e => e.UserId).OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(e => e.GscSite).WithMany().HasForeignKey(e => e.GscSiteId).OnDelete(DeleteBehavior.SetNull);
            entity.HasOne(e => e.Ga4Property).WithMany().HasForeignKey(e => e.Ga4PropertyId).OnDelete(DeleteBehavior.SetNull);
        });

        // AlertTrigger
        builder.Entity<AlertTrigger>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Id).HasDefaultValueSql("newid()");
            entity.Property(e => e.CreatedAt).HasDefaultValueSql("sysutcdatetime()");
            entity.HasOne(e => e.Alert).WithMany(a => a.Triggers).HasForeignKey(e => e.AlertId).OnDelete(DeleteBehavior.Cascade);
        });
    }

    public override int SaveChanges()
    {
        ApplyTenantId();
        return base.SaveChanges();
    }

    public override Task<int> SaveChangesAsync(CancellationToken cancellationToken = new CancellationToken())
    {
        ApplyTenantId();
        return base.SaveChangesAsync(cancellationToken);
    }

    private void ApplyTenantId()
    {
        foreach (var entry in ChangeTracker.Entries<IMultiTenant>())
        {
            if (entry.State == EntityState.Added && CurrentTenantId.HasValue && !entry.Entity.TenantId.HasValue)
            {
                entry.Entity.TenantId = CurrentTenantId.Value;
            }
        }
    }
}
