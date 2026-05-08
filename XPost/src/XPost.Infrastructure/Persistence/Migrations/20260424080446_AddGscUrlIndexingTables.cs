using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace XPost.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddGscUrlIndexingTables : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "Ga4DailyReportCaches");

            migrationBuilder.DropTable(
                name: "GoogleReportSchedules");

            migrationBuilder.DropTable(
                name: "GoogleUserConnections");

            migrationBuilder.DropTable(
                name: "GscPageSearchAnalyticsCaches");

            migrationBuilder.DropTable(
                name: "GscSearchAnalyticsCaches");

            migrationBuilder.CreateTable(
                name: "GoogleConnections",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false, defaultValueSql: "newid()"),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    UserId = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    GoogleEmail = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    GoogleAccountId = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    AccessToken = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    RefreshToken = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    TokenExpiresAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false, defaultValueSql: "sysutcdatetime()"),
                    UpdatedAt = table.Column<DateTime>(type: "datetime2", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_GoogleConnections", x => x.Id);
                    table.ForeignKey(
                        name: "FK_GoogleConnections_AspNetUsers_UserId",
                        column: x => x.UserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "Ga4Properties",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false, defaultValueSql: "newid()"),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    GoogleConnectionId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    PropertyId = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    PropertyName = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    AccountId = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    AccountName = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    IsActive = table.Column<bool>(type: "bit", nullable: false, defaultValue: true),
                    LastSyncedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false, defaultValueSql: "sysutcdatetime()"),
                    UpdatedAt = table.Column<DateTime>(type: "datetime2", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Ga4Properties", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Ga4Properties_GoogleConnections_GoogleConnectionId",
                        column: x => x.GoogleConnectionId,
                        principalTable: "GoogleConnections",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "GscSites",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false, defaultValueSql: "newid()"),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    GoogleConnectionId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SiteUrl = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    SiteType = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    PermissionLevel = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    IsActive = table.Column<bool>(type: "bit", nullable: false, defaultValue: true),
                    LastSyncedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false, defaultValueSql: "sysutcdatetime()"),
                    UpdatedAt = table.Column<DateTime>(type: "datetime2", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_GscSites", x => x.Id);
                    table.ForeignKey(
                        name: "FK_GscSites_GoogleConnections_GoogleConnectionId",
                        column: x => x.GoogleConnectionId,
                        principalTable: "GoogleConnections",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "Ga4Metrics",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false, defaultValueSql: "newid()"),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Ga4PropertyId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Date = table.Column<DateOnly>(type: "date", nullable: false),
                    PagePath = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    Country = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    DeviceCategory = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    SessionSource = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    SessionMedium = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    Sessions = table.Column<long>(type: "bigint", nullable: false),
                    Users = table.Column<long>(type: "bigint", nullable: false),
                    NewUsers = table.Column<long>(type: "bigint", nullable: false),
                    PageViews = table.Column<long>(type: "bigint", nullable: false),
                    BounceRate = table.Column<double>(type: "float", nullable: false),
                    AvgSessionDuration = table.Column<double>(type: "float", nullable: false),
                    Conversions = table.Column<long>(type: "bigint", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false, defaultValueSql: "sysutcdatetime()"),
                    UpdatedAt = table.Column<DateTime>(type: "datetime2", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Ga4Metrics", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Ga4Metrics_Ga4Properties_Ga4PropertyId",
                        column: x => x.Ga4PropertyId,
                        principalTable: "Ga4Properties",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "Alerts",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false, defaultValueSql: "newid()"),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    UserId = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    Name = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    MetricType = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    GscSiteId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Ga4PropertyId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Condition = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    Threshold = table.Column<double>(type: "float", nullable: false, defaultValue: 0.0),
                    CompareWith = table.Column<string>(type: "nvarchar(max)", nullable: false, defaultValue: "PREVIOUS_DAY"),
                    IsActive = table.Column<bool>(type: "bit", nullable: false, defaultValue: true),
                    NotificationEmail = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    LastTriggeredAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false, defaultValueSql: "sysutcdatetime()"),
                    UpdatedAt = table.Column<DateTime>(type: "datetime2", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Alerts", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Alerts_AspNetUsers_UserId",
                        column: x => x.UserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_Alerts_Ga4Properties_Ga4PropertyId",
                        column: x => x.Ga4PropertyId,
                        principalTable: "Ga4Properties",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "FK_Alerts_GscSites_GscSiteId",
                        column: x => x.GscSiteId,
                        principalTable: "GscSites",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                });

            migrationBuilder.CreateTable(
                name: "GscIndexDailySnapshots",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false, defaultValueSql: "newid()"),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    GscSiteId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SnapshotDate = table.Column<DateOnly>(type: "date", nullable: false),
                    IndexedCount = table.Column<int>(type: "int", nullable: false),
                    NotIndexedCount = table.Column<int>(type: "int", nullable: false),
                    TotalTracked = table.Column<int>(type: "int", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false, defaultValueSql: "sysutcdatetime()"),
                    UpdatedAt = table.Column<DateTime>(type: "datetime2", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_GscIndexDailySnapshots", x => x.Id);
                    table.ForeignKey(
                        name: "FK_GscIndexDailySnapshots_GscSites_GscSiteId",
                        column: x => x.GscSiteId,
                        principalTable: "GscSites",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "GscMetrics",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false, defaultValueSql: "newid()"),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    GscSiteId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Date = table.Column<DateOnly>(type: "date", nullable: false),
                    Query = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    Page = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    Country = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    Device = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    Clicks = table.Column<long>(type: "bigint", nullable: false),
                    Impressions = table.Column<long>(type: "bigint", nullable: false),
                    Ctr = table.Column<double>(type: "float", nullable: false),
                    Position = table.Column<double>(type: "float", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false, defaultValueSql: "sysutcdatetime()"),
                    UpdatedAt = table.Column<DateTime>(type: "datetime2", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_GscMetrics", x => x.Id);
                    table.ForeignKey(
                        name: "FK_GscMetrics_GscSites_GscSiteId",
                        column: x => x.GscSiteId,
                        principalTable: "GscSites",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "GscUrlIndexRecords",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false, defaultValueSql: "newid()"),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    GscSiteId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    UrlHash = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    InspectionUrl = table.Column<string>(type: "nvarchar(2048)", maxLength: 2048, nullable: false),
                    CoverageState = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: false),
                    IndexingState = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    PageFetchState = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    RobotsTxtState = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    IsIndexed = table.Column<bool>(type: "bit", nullable: false),
                    LastCrawlTime = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    CanonicalUrl = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    MobileIssuesJson = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    InspectedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false, defaultValueSql: "sysutcdatetime()"),
                    UpdatedAt = table.Column<DateTime>(type: "datetime2", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_GscUrlIndexRecords", x => x.Id);
                    table.ForeignKey(
                        name: "FK_GscUrlIndexRecords_GscSites_GscSiteId",
                        column: x => x.GscSiteId,
                        principalTable: "GscSites",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "ReportSchedules",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false, defaultValueSql: "newid()"),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    UserId = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    Name = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    ReportType = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    GscSiteId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Ga4PropertyId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Frequency = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    CronExpression = table.Column<string>(type: "nvarchar(max)", nullable: false, defaultValue: "0 8 * * *"),
                    Recipients = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    IsActive = table.Column<bool>(type: "bit", nullable: false, defaultValue: true),
                    LastRunAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    NextRunAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false, defaultValueSql: "sysutcdatetime()"),
                    UpdatedAt = table.Column<DateTime>(type: "datetime2", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ReportSchedules", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ReportSchedules_AspNetUsers_UserId",
                        column: x => x.UserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_ReportSchedules_Ga4Properties_Ga4PropertyId",
                        column: x => x.Ga4PropertyId,
                        principalTable: "Ga4Properties",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "FK_ReportSchedules_GscSites_GscSiteId",
                        column: x => x.GscSiteId,
                        principalTable: "GscSites",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                });

            migrationBuilder.CreateTable(
                name: "AlertTriggers",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false, defaultValueSql: "newid()"),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    AlertId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    TriggeredAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CurrentValue = table.Column<double>(type: "float", nullable: false),
                    PreviousValue = table.Column<double>(type: "float", nullable: false),
                    ChangePercent = table.Column<double>(type: "float", nullable: false),
                    Message = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    EmailSent = table.Column<bool>(type: "bit", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false, defaultValueSql: "sysutcdatetime()"),
                    UpdatedAt = table.Column<DateTime>(type: "datetime2", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AlertTriggers", x => x.Id);
                    table.ForeignKey(
                        name: "FK_AlertTriggers_Alerts_AlertId",
                        column: x => x.AlertId,
                        principalTable: "Alerts",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "ReportExecutions",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false, defaultValueSql: "newid()"),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    ReportScheduleId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    StartedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CompletedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    Status = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    ErrorMessage = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    ReportFileUrl = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    RecipientsCount = table.Column<int>(type: "int", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false, defaultValueSql: "sysutcdatetime()"),
                    UpdatedAt = table.Column<DateTime>(type: "datetime2", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ReportExecutions", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ReportExecutions_ReportSchedules_ReportScheduleId",
                        column: x => x.ReportScheduleId,
                        principalTable: "ReportSchedules",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Alerts_Ga4PropertyId",
                table: "Alerts",
                column: "Ga4PropertyId");

            migrationBuilder.CreateIndex(
                name: "IX_Alerts_GscSiteId",
                table: "Alerts",
                column: "GscSiteId");

            migrationBuilder.CreateIndex(
                name: "IX_Alerts_UserId",
                table: "Alerts",
                column: "UserId");

            migrationBuilder.CreateIndex(
                name: "IX_AlertTriggers_AlertId",
                table: "AlertTriggers",
                column: "AlertId");

            migrationBuilder.CreateIndex(
                name: "IX_Ga4Metrics_Ga4PropertyId_Date",
                table: "Ga4Metrics",
                columns: new[] { "Ga4PropertyId", "Date" });

            migrationBuilder.CreateIndex(
                name: "IX_Ga4Properties_GoogleConnectionId",
                table: "Ga4Properties",
                column: "GoogleConnectionId");

            migrationBuilder.CreateIndex(
                name: "IX_GoogleConnections_UserId",
                table: "GoogleConnections",
                column: "UserId");

            migrationBuilder.CreateIndex(
                name: "IX_GscIndexDailySnapshots_GscSiteId_SnapshotDate",
                table: "GscIndexDailySnapshots",
                columns: new[] { "GscSiteId", "SnapshotDate" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_GscMetrics_GscSiteId_Date",
                table: "GscMetrics",
                columns: new[] { "GscSiteId", "Date" });

            migrationBuilder.CreateIndex(
                name: "IX_GscSites_GoogleConnectionId",
                table: "GscSites",
                column: "GoogleConnectionId");

            migrationBuilder.CreateIndex(
                name: "IX_GscUrlIndexRecords_GscSiteId_UrlHash",
                table: "GscUrlIndexRecords",
                columns: new[] { "GscSiteId", "UrlHash" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ReportExecutions_ReportScheduleId",
                table: "ReportExecutions",
                column: "ReportScheduleId");

            migrationBuilder.CreateIndex(
                name: "IX_ReportSchedules_Ga4PropertyId",
                table: "ReportSchedules",
                column: "Ga4PropertyId");

            migrationBuilder.CreateIndex(
                name: "IX_ReportSchedules_GscSiteId",
                table: "ReportSchedules",
                column: "GscSiteId");

            migrationBuilder.CreateIndex(
                name: "IX_ReportSchedules_UserId",
                table: "ReportSchedules",
                column: "UserId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "AlertTriggers");

            migrationBuilder.DropTable(
                name: "Ga4Metrics");

            migrationBuilder.DropTable(
                name: "GscIndexDailySnapshots");

            migrationBuilder.DropTable(
                name: "GscMetrics");

            migrationBuilder.DropTable(
                name: "GscUrlIndexRecords");

            migrationBuilder.DropTable(
                name: "ReportExecutions");

            migrationBuilder.DropTable(
                name: "Alerts");

            migrationBuilder.DropTable(
                name: "ReportSchedules");

            migrationBuilder.DropTable(
                name: "Ga4Properties");

            migrationBuilder.DropTable(
                name: "GscSites");

            migrationBuilder.DropTable(
                name: "GoogleConnections");

            migrationBuilder.CreateTable(
                name: "Ga4DailyReportCaches",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false, defaultValueSql: "newid()"),
                    UserId = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    DateFrom = table.Column<DateOnly>(type: "date", nullable: false),
                    DateTo = table.Column<DateOnly>(type: "date", nullable: false),
                    PayloadJson = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    PropertyResourceName = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    SyncedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Ga4DailyReportCaches", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Ga4DailyReportCaches_AspNetUsers_UserId",
                        column: x => x.UserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "GoogleReportSchedules",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false, defaultValueSql: "newid()"),
                    UserId = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    DataSource = table.Column<int>(type: "int", nullable: false),
                    Ga4PropertyResourceName = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    Language = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    LastRunAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    Name = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    NextRunAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    OnlyWhenSignificantChange = table.Column<bool>(type: "bit", nullable: false),
                    Period = table.Column<int>(type: "int", nullable: false),
                    RecipientEmails = table.Column<string>(type: "nvarchar(4000)", maxLength: 4000, nullable: false),
                    SearchConsoleSiteUrl = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: true),
                    SendTimeMinutesLocal = table.Column<int>(type: "int", nullable: false),
                    TemplateKey = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    TimezoneId = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    UpdatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_GoogleReportSchedules", x => x.Id);
                    table.ForeignKey(
                        name: "FK_GoogleReportSchedules_AspNetUsers_UserId",
                        column: x => x.UserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "GoogleUserConnections",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false, defaultValueSql: "newid()"),
                    UserId = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    AccessToken = table.Column<string>(type: "nvarchar(4000)", maxLength: 4000, nullable: true),
                    AccessTokenExpiresAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    EncryptedRefreshToken = table.Column<string>(type: "nvarchar(4000)", maxLength: 4000, nullable: false),
                    Ga4AccountDisplayName = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    Ga4PropertyDisplayName = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    Ga4PropertyResourceName = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    LastGa4SyncAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LastGscSyncAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    Scopes = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: false),
                    SearchConsolePermissionLevel = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    SearchConsoleSiteUrl = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: true),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    TokenStatus = table.Column<int>(type: "int", nullable: false),
                    UpdatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_GoogleUserConnections", x => x.Id);
                    table.ForeignKey(
                        name: "FK_GoogleUserConnections_AspNetUsers_UserId",
                        column: x => x.UserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "GscPageSearchAnalyticsCaches",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false, defaultValueSql: "newid()"),
                    UserId = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    DateFrom = table.Column<DateOnly>(type: "date", nullable: false),
                    DateTo = table.Column<DateOnly>(type: "date", nullable: false),
                    PayloadJson = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    SiteUrl = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: false),
                    SyncedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_GscPageSearchAnalyticsCaches", x => x.Id);
                    table.ForeignKey(
                        name: "FK_GscPageSearchAnalyticsCaches_AspNetUsers_UserId",
                        column: x => x.UserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "GscSearchAnalyticsCaches",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false, defaultValueSql: "newid()"),
                    UserId = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    DateFrom = table.Column<DateOnly>(type: "date", nullable: false),
                    DateTo = table.Column<DateOnly>(type: "date", nullable: false),
                    PayloadJson = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    SiteUrl = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: false),
                    SyncedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_GscSearchAnalyticsCaches", x => x.Id);
                    table.ForeignKey(
                        name: "FK_GscSearchAnalyticsCaches_AspNetUsers_UserId",
                        column: x => x.UserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Ga4DailyReportCaches_UserId_PropertyResourceName_DateFrom_DateTo",
                table: "Ga4DailyReportCaches",
                columns: new[] { "UserId", "PropertyResourceName", "DateFrom", "DateTo" });

            migrationBuilder.CreateIndex(
                name: "IX_GoogleReportSchedules_UserId",
                table: "GoogleReportSchedules",
                column: "UserId");

            migrationBuilder.CreateIndex(
                name: "IX_GoogleUserConnections_UserId",
                table: "GoogleUserConnections",
                column: "UserId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_GscPageSearchAnalyticsCaches_UserId_SiteUrl_DateFrom_DateTo",
                table: "GscPageSearchAnalyticsCaches",
                columns: new[] { "UserId", "SiteUrl", "DateFrom", "DateTo" });

            migrationBuilder.CreateIndex(
                name: "IX_GscSearchAnalyticsCaches_UserId_SiteUrl_DateFrom_DateTo",
                table: "GscSearchAnalyticsCaches",
                columns: new[] { "UserId", "SiteUrl", "DateFrom", "DateTo" });
        }
    }
}
