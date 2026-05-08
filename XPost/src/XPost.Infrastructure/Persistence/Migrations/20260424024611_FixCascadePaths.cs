using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace XPost.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class FixCascadePaths : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_PostTargets_SocialAccounts_SocialAccountId",
                table: "PostTargets");

            migrationBuilder.AddForeignKey(
                name: "FK_PostTargets_SocialAccounts_SocialAccountId",
                table: "PostTargets",
                column: "SocialAccountId",
                principalTable: "SocialAccounts",
                principalColumn: "Id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_PostTargets_SocialAccounts_SocialAccountId",
                table: "PostTargets");

            migrationBuilder.AddForeignKey(
                name: "FK_PostTargets_SocialAccounts_SocialAccountId",
                table: "PostTargets",
                column: "SocialAccountId",
                principalTable: "SocialAccounts",
                principalColumn: "Id",
                onDelete: ReferentialAction.Cascade);
        }
    }
}
