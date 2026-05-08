using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace XPost.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class Ga4TenantSyncModulesAndPropertySyncError : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "Ga4SyncModuleAcquisition",
                table: "Tenants",
                type: "bit",
                nullable: false,
                defaultValue: true);

            migrationBuilder.AddColumn<bool>(
                name: "Ga4SyncModuleEngagement",
                table: "Tenants",
                type: "bit",
                nullable: false,
                defaultValue: true);

            migrationBuilder.AddColumn<bool>(
                name: "Ga4SyncModuleEvents",
                table: "Tenants",
                type: "bit",
                nullable: false,
                defaultValue: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "LastSyncErrorAtUtc",
                table: "Ga4Properties",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "LastSyncErrorMessage",
                table: "Ga4Properties",
                type: "nvarchar(2000)",
                maxLength: 2000,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(name: "LastSyncErrorMessage", table: "Ga4Properties");
            migrationBuilder.DropColumn(name: "LastSyncErrorAtUtc", table: "Ga4Properties");
            migrationBuilder.DropColumn(name: "Ga4SyncModuleEvents", table: "Tenants");
            migrationBuilder.DropColumn(name: "Ga4SyncModuleEngagement", table: "Tenants");
            migrationBuilder.DropColumn(name: "Ga4SyncModuleAcquisition", table: "Tenants");
        }
    }
}
