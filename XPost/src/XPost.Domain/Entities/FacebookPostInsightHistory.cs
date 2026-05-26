using XPost.Domain.Common;
using XPost.Domain.Interfaces;

namespace XPost.Domain.Entities;

public class FacebookPostInsightHistory : BaseEntity, IMultiTenant
{
    public Guid? TenantId { get; set; }
    public Guid SocialAccountId { get; set; }
    public string FacebookPostId { get; set; } = string.Empty;
    public DateOnly RecordDate { get; set; }
    public long LikeCount { get; set; }
    public long CommentCount { get; set; }
    public long ShareCount { get; set; }
    public long Reach { get; set; }
    public long Views { get; set; }
    public long VideoViews { get; set; }
    public long Engagements { get; set; }
    public long Reactions { get; set; }
    public long Saves { get; set; }
    public long Follows { get; set; }
    public long LinkClicks { get; set; }

    public SocialAccount SocialAccount { get; set; } = null!;
}
