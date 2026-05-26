using XPost.Domain.Common;
using XPost.Domain.Interfaces;

namespace XPost.Domain.Entities;

public class AutoReplyRule : BaseEntity, IMultiTenant
{
    public Guid? TenantId { get; set; }
    public string UserId { get; set; } = string.Empty;
    public string Keyword { get; set; } = string.Empty;
    public string ReplyTemplate { get; set; } = string.Empty;
    public int Platform { get; set; }
    public Guid PageAccountId { get; set; }
    public bool IsActive { get; set; } = true;
    public string MatchType { get; set; } = "contains";
    public int TriggerCount { get; set; } = 0;
}
