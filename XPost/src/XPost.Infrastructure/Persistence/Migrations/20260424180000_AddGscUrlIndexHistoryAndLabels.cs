using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace XPost.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddGscUrlIndexHistoryAndLabels : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "StatusLabel",
                table: "GscUrlIndexRecords",
                type: "nvarchar(100)",
                maxLength: 100,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "ReasonLabel",
                table: "GscUrlIndexRecords",
                type: "nvarchar(500)",
                maxLength: 500,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<bool>(
                name: "IsMonitored",
                table: "GscUrlIndexRecords",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<DateTime>(
                name: "MonitoredAlertSentAtUtc",
                table: "GscUrlIndexRecords",
                type: "datetime2",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "GscUrlIndexHistories",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false, defaultValueSql: "newid()"),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    GscSiteId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    UrlHash = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    InspectionUrl = table.Column<string>(type: "nvarchar(2048)", maxLength: 2048, nullable: false),
                    IsIndexed = table.Column<bool>(type: "bit", nullable: false),
                    StatusLabel = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    ReasonLabel = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: false),
                    CoverageState = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: false),
                    IndexingState = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    PageFetchState = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    InspectedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false, defaultValueSql: "sysutcdatetime()"),
                    UpdatedAt = table.Column<DateTime>(type: "datetime2", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_GscUrlIndexHistories", x => x.Id);
                    table.ForeignKey(
                        name: "FK_GscUrlIndexHistories_GscSites_GscSiteId",
                        column: x => x.GscSiteId,
                        principalTable: "GscSites",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_GscUrlIndexHistories_GscSiteId_UrlHash_InspectedAtUtc",
                table: "GscUrlIndexHistories",
                columns: new[] { "GscSiteId", "UrlHash", "InspectedAtUtc" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "GscUrlIndexHistories");

            migrationBuilder.DropColumn(
                name: "StatusLabel",
                table: "GscUrlIndexRecords");

            migrationBuilder.DropColumn(
                name: "ReasonLabel",
                table: "GscUrlIndexRecords");

            migrationBuilder.DropColumn(
                name: "IsMonitored",
                table: "GscUrlIndexRecords");

            migrationBuilder.DropColumn(
                name: "MonitoredAlertSentAtUtc",
                table: "GscUrlIndexRecords");
        }
    }
}
