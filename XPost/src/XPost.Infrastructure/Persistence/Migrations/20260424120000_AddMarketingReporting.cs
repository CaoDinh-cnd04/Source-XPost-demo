using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace XPost.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddMarketingReporting : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Drop any stale tables from a previous partial attempt
            migrationBuilder.Sql(@"
                DROP TABLE IF EXISTS GoogleReportSchedules;
                DROP TABLE IF EXISTS Ga4DailyReportCaches;
                DROP TABLE IF EXISTS GscPageReportCaches;
            ");

            migrationBuilder.Sql(@"
                IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME = 'GoogleConnections')
                CREATE TABLE GoogleConnections (
                    Id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID(),
                    TenantId UNIQUEIDENTIFIER NULL,
                    UserId NVARCHAR(450) NOT NULL,
                    GoogleEmail NVARCHAR(500) NOT NULL,
                    GoogleAccountId NVARCHAR(200) NULL,
                    AccessToken NVARCHAR(MAX) NOT NULL,
                    RefreshToken NVARCHAR(MAX) NULL,
                    TokenExpiresAtUtc DATETIME2 NOT NULL,
                    IsActive BIT NOT NULL DEFAULT 1,
                    CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
                    UpdatedAt DATETIME2 NULL,
                    CONSTRAINT PK_GoogleConnections PRIMARY KEY (Id),
                    CONSTRAINT FK_GoogleConnections_AspNetUsers FOREIGN KEY (UserId)
                        REFERENCES AspNetUsers(Id) ON DELETE CASCADE
                );
            ");

            migrationBuilder.Sql(@"
                IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME = 'GscSites')
                CREATE TABLE GscSites (
                    Id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID(),
                    TenantId UNIQUEIDENTIFIER NULL,
                    GoogleConnectionId UNIQUEIDENTIFIER NOT NULL,
                    SiteUrl NVARCHAR(1000) NOT NULL,
                    SiteType NVARCHAR(100) NULL,
                    PermissionLevel NVARCHAR(100) NULL,
                    IsActive BIT NOT NULL DEFAULT 1,
                    LastSyncedAtUtc DATETIME2 NULL,
                    CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
                    UpdatedAt DATETIME2 NULL,
                    CONSTRAINT PK_GscSites PRIMARY KEY (Id),
                    CONSTRAINT FK_GscSites_GoogleConnections FOREIGN KEY (GoogleConnectionId)
                        REFERENCES GoogleConnections(Id) ON DELETE CASCADE
                );
            ");

            migrationBuilder.Sql(@"
                IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME = 'GscMetrics')
                BEGIN
                    CREATE TABLE GscMetrics (
                        Id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID(),
                        TenantId UNIQUEIDENTIFIER NULL,
                        GscSiteId UNIQUEIDENTIFIER NOT NULL,
                        Date DATE NOT NULL,
                        Query NVARCHAR(1000) NULL,
                        Page NVARCHAR(2000) NULL,
                        Country NVARCHAR(10) NULL,
                        Device NVARCHAR(50) NULL,
                        Clicks BIGINT NOT NULL DEFAULT 0,
                        Impressions BIGINT NOT NULL DEFAULT 0,
                        Ctr FLOAT NOT NULL DEFAULT 0,
                        Position FLOAT NOT NULL DEFAULT 0,
                        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
                        UpdatedAt DATETIME2 NULL,
                        CONSTRAINT PK_GscMetrics PRIMARY KEY (Id),
                        CONSTRAINT FK_GscMetrics_GscSites FOREIGN KEY (GscSiteId)
                            REFERENCES GscSites(Id) ON DELETE CASCADE
                    );
                    CREATE INDEX IX_GscMetrics_SiteId_Date ON GscMetrics (GscSiteId, Date);
                END
            ");

            migrationBuilder.Sql(@"
                IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME = 'Ga4Properties')
                CREATE TABLE Ga4Properties (
                    Id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID(),
                    TenantId UNIQUEIDENTIFIER NULL,
                    GoogleConnectionId UNIQUEIDENTIFIER NOT NULL,
                    PropertyId NVARCHAR(100) NOT NULL,
                    PropertyName NVARCHAR(500) NOT NULL,
                    AccountId NVARCHAR(100) NULL,
                    AccountName NVARCHAR(500) NULL,
                    IsActive BIT NOT NULL DEFAULT 1,
                    LastSyncedAtUtc DATETIME2 NULL,
                    CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
                    UpdatedAt DATETIME2 NULL,
                    CONSTRAINT PK_Ga4Properties PRIMARY KEY (Id),
                    CONSTRAINT FK_Ga4Properties_GoogleConnections FOREIGN KEY (GoogleConnectionId)
                        REFERENCES GoogleConnections(Id) ON DELETE CASCADE
                );
            ");

            migrationBuilder.Sql(@"
                IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME = 'Ga4Metrics')
                BEGIN
                    CREATE TABLE Ga4Metrics (
                        Id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID(),
                        TenantId UNIQUEIDENTIFIER NULL,
                        Ga4PropertyId UNIQUEIDENTIFIER NOT NULL,
                        Date DATE NOT NULL,
                        PagePath NVARCHAR(2000) NULL,
                        Country NVARCHAR(100) NULL,
                        DeviceCategory NVARCHAR(50) NULL,
                        SessionSource NVARCHAR(500) NULL,
                        SessionMedium NVARCHAR(500) NULL,
                        Sessions BIGINT NOT NULL DEFAULT 0,
                        Users BIGINT NOT NULL DEFAULT 0,
                        NewUsers BIGINT NOT NULL DEFAULT 0,
                        PageViews BIGINT NOT NULL DEFAULT 0,
                        BounceRate FLOAT NOT NULL DEFAULT 0,
                        AvgSessionDuration FLOAT NOT NULL DEFAULT 0,
                        Conversions BIGINT NOT NULL DEFAULT 0,
                        CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
                        UpdatedAt DATETIME2 NULL,
                        CONSTRAINT PK_Ga4Metrics PRIMARY KEY (Id),
                        CONSTRAINT FK_Ga4Metrics_Ga4Properties FOREIGN KEY (Ga4PropertyId)
                            REFERENCES Ga4Properties(Id) ON DELETE CASCADE
                    );
                    CREATE INDEX IX_Ga4Metrics_PropertyId_Date ON Ga4Metrics (Ga4PropertyId, Date);
                END
            ");

            migrationBuilder.Sql(@"
                IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME = 'ReportSchedules')
                CREATE TABLE ReportSchedules (
                    Id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID(),
                    TenantId UNIQUEIDENTIFIER NULL,
                    UserId NVARCHAR(450) NOT NULL,
                    Name NVARCHAR(500) NOT NULL,
                    ReportType NVARCHAR(50) NOT NULL,
                    GscSiteId UNIQUEIDENTIFIER NULL,
                    Ga4PropertyId UNIQUEIDENTIFIER NULL,
                    Frequency NVARCHAR(50) NOT NULL,
                    CronExpression NVARCHAR(100) NOT NULL DEFAULT '0 8 * * *',
                    Recipients NVARCHAR(MAX) NOT NULL,
                    IsActive BIT NOT NULL DEFAULT 1,
                    LastRunAtUtc DATETIME2 NULL,
                    NextRunAtUtc DATETIME2 NULL,
                    CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
                    UpdatedAt DATETIME2 NULL,
                    CONSTRAINT PK_ReportSchedules PRIMARY KEY (Id),
                    CONSTRAINT FK_ReportSchedules_AspNetUsers FOREIGN KEY (UserId)
                        REFERENCES AspNetUsers(Id) ON DELETE CASCADE
                );
            ");

            migrationBuilder.Sql(@"
                IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME = 'ReportExecutions')
                CREATE TABLE ReportExecutions (
                    Id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID(),
                    TenantId UNIQUEIDENTIFIER NULL,
                    ReportScheduleId UNIQUEIDENTIFIER NOT NULL,
                    StartedAtUtc DATETIME2 NOT NULL,
                    CompletedAtUtc DATETIME2 NULL,
                    Status NVARCHAR(50) NOT NULL,
                    ErrorMessage NVARCHAR(MAX) NULL,
                    ReportFileUrl NVARCHAR(1000) NULL,
                    RecipientsCount INT NULL,
                    CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
                    UpdatedAt DATETIME2 NULL,
                    CONSTRAINT PK_ReportExecutions PRIMARY KEY (Id),
                    CONSTRAINT FK_ReportExecutions_ReportSchedules FOREIGN KEY (ReportScheduleId)
                        REFERENCES ReportSchedules(Id) ON DELETE CASCADE
                );
            ");

            migrationBuilder.Sql(@"
                IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME = 'Alerts')
                CREATE TABLE Alerts (
                    Id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID(),
                    TenantId UNIQUEIDENTIFIER NULL,
                    UserId NVARCHAR(450) NOT NULL,
                    Name NVARCHAR(500) NOT NULL,
                    MetricType NVARCHAR(50) NOT NULL,
                    GscSiteId UNIQUEIDENTIFIER NULL,
                    Ga4PropertyId UNIQUEIDENTIFIER NULL,
                    Condition NVARCHAR(50) NOT NULL,
                    Threshold FLOAT NOT NULL DEFAULT 0,
                    CompareWith NVARCHAR(50) NOT NULL DEFAULT 'PREVIOUS_DAY',
                    IsActive BIT NOT NULL DEFAULT 1,
                    NotificationEmail NVARCHAR(500) NOT NULL,
                    LastTriggeredAtUtc DATETIME2 NULL,
                    CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
                    UpdatedAt DATETIME2 NULL,
                    CONSTRAINT PK_Alerts PRIMARY KEY (Id),
                    CONSTRAINT FK_Alerts_AspNetUsers FOREIGN KEY (UserId)
                        REFERENCES AspNetUsers(Id) ON DELETE CASCADE
                );
            ");

            migrationBuilder.Sql(@"
                IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME = 'AlertTriggers')
                CREATE TABLE AlertTriggers (
                    Id UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID(),
                    TenantId UNIQUEIDENTIFIER NULL,
                    AlertId UNIQUEIDENTIFIER NOT NULL,
                    TriggeredAtUtc DATETIME2 NOT NULL,
                    CurrentValue FLOAT NOT NULL DEFAULT 0,
                    PreviousValue FLOAT NOT NULL DEFAULT 0,
                    ChangePercent FLOAT NOT NULL DEFAULT 0,
                    Message NVARCHAR(MAX) NOT NULL,
                    EmailSent BIT NOT NULL DEFAULT 0,
                    CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
                    UpdatedAt DATETIME2 NULL,
                    CONSTRAINT PK_AlertTriggers PRIMARY KEY (Id),
                    CONSTRAINT FK_AlertTriggers_Alerts FOREIGN KEY (AlertId)
                        REFERENCES Alerts(Id) ON DELETE CASCADE
                );
            ");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("DROP TABLE IF EXISTS AlertTriggers;");
            migrationBuilder.Sql("DROP TABLE IF EXISTS Alerts;");
            migrationBuilder.Sql("DROP TABLE IF EXISTS ReportExecutions;");
            migrationBuilder.Sql("DROP TABLE IF EXISTS ReportSchedules;");
            migrationBuilder.Sql("DROP TABLE IF EXISTS Ga4Metrics;");
            migrationBuilder.Sql("DROP TABLE IF EXISTS Ga4Properties;");
            migrationBuilder.Sql("DROP TABLE IF EXISTS GscMetrics;");
            migrationBuilder.Sql("DROP TABLE IF EXISTS GscSites;");
            migrationBuilder.Sql("DROP TABLE IF EXISTS GoogleConnections;");
        }
    }
}
