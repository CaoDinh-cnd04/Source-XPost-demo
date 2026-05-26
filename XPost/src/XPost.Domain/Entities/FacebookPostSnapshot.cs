using XPost.Domain.Common;
using XPost.Domain.Interfaces;

namespace XPost.Domain.Entities;

public class FacebookPostSnapshot : BaseEntity, IMultiTenant
{
    public Guid? TenantId { get; set; }
    public Guid SocialAccountId { get; set; }
    public string UserId { get; set; } = string.Empty;
    public string PageId { get; set; } = string.Empty;
    public string FacebookPostId { get; set; } = string.Empty;
    public string? Message { get; set; }
    public string? Story { get; set; }
    public string? FullPicture { get; set; }
    public string? Permalink { get; set; }
    public DateTime CreatedTimeUtc { get; set; }
    public long LikeCount { get; set; }
    public long CommentCount { get; set; }
    public long ShareCount { get; set; }
    public long Reach { get; set; }
    public long Views { get; set; }
    public long VideoViews { get; set; }
    public long Viewers { get; set; }
    public long Follows { get; set; }
    public long Engagements { get; set; }
    public long Reactions { get; set; }
    public long Saves { get; set; }
    public long LinkClicks { get; set; }
    public long WatchTime { get; set; }
    public long AverageVideoWatchTime { get; set; }
    public long ThreeSecondVideoViews { get; set; }
    public decimal EstimatedEarnings { get; set; }
    public bool HasInsightsData { get; set; }
    public DateTime SyncedAtUtc { get; set; } = DateTime.UtcNow;

    public SocialAccount SocialAccount { get; set; } = null!;
}
