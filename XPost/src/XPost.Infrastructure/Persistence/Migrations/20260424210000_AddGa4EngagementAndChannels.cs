using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace XPost.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddGa4EngagementAndChannels : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<long>(
                name: "EngagedSessions",
                table: "Ga4Metrics",
                type: "bigint",
                nullable: false,
                defaultValue: 0L);

            migrationBuilder.AddColumn<double>(
                name: "EngagementRate",
                table: "Ga4Metrics",
                type: "float",
                nullable: false,
                defaultValue: 0.0);

            migrationBuilder.AddColumn<string>(
                name: "SessionDefaultChannelGroup",
                table: "Ga4Metrics",
                type: "nvarchar(128)",
                maxLength: 128,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(name: "SessionDefaultChannelGroup", table: "Ga4Metrics");
            migrationBuilder.DropColumn(name: "EngagementRate", table: "Ga4Metrics");
            migrationBuilder.DropColumn(name: "EngagedSessions", table: "Ga4Metrics");
        }
    }
}
