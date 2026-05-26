record FacebookExchangeRequest(string Code);
record FacebookPageDto(string PageId, string PageName, string PageToken, string? PictureUrl, FacebookInstagramDto? Instagram);
record FacebookInstagramDto(string InstagramId, string Username, string? PictureUrl);
record SaveFacebookPagesRequest(List<FacebookPageDto> Pages);
record CommentActionRequest(string PageAccountId, string? Message);
record FacebookPostActionRequest(string PageAccountId, string? Message);
record HideCommentRequest(string PageAccountId, bool Hide);
record MessengerReplyRequest(string PageAccountId, string RecipientId, string? Message);
record FacebookVerifyPostsRequest(string PageAccountId, List<string> PostIds);
record InstagramCommentActionRequest(Guid AccountId, string? Message);
record HideInstagramCommentRequest(Guid AccountId, bool Hide);
record SocialMediaItemRequest(string Url, string MediaType);
record UpsertSocialPostRequest(
    string Title,
    string? Content,
    string? LinkUrl,
    string? FeaturedImageUrl,
    List<SocialMediaItemRequest>? Media,
    List<Guid> SocialAccountIds,
    DateTime? ScheduledTimeUtc,
    int Status,
    bool AllowComment,
    string? Privacy,
    string? ContentType,
    string? Tags);
record SocialPublishRequest(List<Guid> SocialAccountIds, DateTime? ScheduledTimeUtc);
record RescheduleSocialTargetRequest(DateTime ScheduledTimeUtc);
record InstagramReplyRequest(string IgAccountId, string? Message);
record IgDmReplyRequest(string IgAccountId, string RecipientId, string? Message);
record AutoReplyRuleDto(string Keyword, string ReplyTemplate, int Platform, string PageAccountId, bool IsActive, string? MatchType);
record VerifyPostsRequest(string PageAccountId, List<string> PostIds);
record FacebookCommentCountRequest(List<string> PostIds);
record BulkCommentActionRequest(string PageAccountId, List<string> CommentIds, bool Hide = false);
