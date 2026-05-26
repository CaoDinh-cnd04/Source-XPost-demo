using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace XPost.Infrastructure.Social;

public record FacebookPageInfo(
    string PageId, string PageName, string PageToken, string? PictureUrl,
    FacebookInstagramInfo? Instagram);

public record FacebookInstagramInfo(
    string InstagramId, string Username, string? PictureUrl);

public record MetaTokenHealth(
    bool IsValid,
    DateTime? ExpiresAtUtc,
    string? AppId,
    string? UserId,
    IReadOnlyList<string> Scopes,
    string? ErrorMessage);

public record InstagramSendResult(
    bool Ok,
    string? Error,
    string? MetaBody = null,
    string? Mode = null,
    int? StatusCode = null);

public record MetaMutationResult(
    bool Ok,
    string? Error = null,
    string? MetaBody = null,
    int? StatusCode = null,
    bool UnsupportedCapability = false);

public record FacebookPost(
    string Id, string? Message, string? Story, string? FullPicture,
    long? LikeCount, long? CommentCount, string? Permalink, DateTime CreatedTime,
    long ShareCount = 0, long Reach = 0, long Views = 0, long VideoViews = 0,
    long Viewers = 0, long Follows = 0, long Engagements = 0,
    long Reactions = 0, long Saves = 0, long LinkClicks = 0,
    long WatchTime = 0, long AverageVideoWatchTime = 0,
    long ThreeSecondVideoViews = 0, decimal EstimatedEarnings = 0,
    bool HasInsightsData = false);

public record FacebookComment(
    string Id, string? Message, bool IsHidden, DateTime CreatedTime,
    string? FromId, string? FromName, string? FromPicture,
    List<FacebookComment>? Replies = null,
    long LikeCount = 0,
    string? ParentId = null);

public record FacebookConversation(
    string Id, string? Snippet, DateTime UpdatedTime,
    string? ParticipantId, string? ParticipantName, string? ParticipantPicture,
    int UnreadCount = 0);

public record FacebookMessage(
    string Id, string? Message, DateTime CreatedTime,
    string? FromId, string? FromName, bool IsFromPage,
    string? FromPicture = null);

public record InstagramMedia(
    string Id, string MediaType, string? MediaUrl, string? ThumbnailUrl,
    string? Caption, long LikeCount, long CommentsCount,
    string? Permalink, DateTime Timestamp);

public record InstagramComment(
    string Id, string? Text, string? Username, DateTime Timestamp,
    List<InstagramComment>? Replies = null,
    long LikeCount = 0,
    string? ProfilePictureUrl = null);

public class FacebookApiService
{
    private readonly IHttpClientFactory _http;
    private readonly IConfiguration _config;
    private readonly ILogger<FacebookApiService> _logger;
    private readonly SocialAuthorCacheService _authorCache;
    private const string Graph = "https://graph.facebook.com/v21.0";
    private const string FacebookCommentFields = "id,message,is_hidden,created_time,like_count,parent{id},from{id,name,picture{url}}";

    public FacebookApiService(IHttpClientFactory http, IConfiguration config, ILogger<FacebookApiService> logger, SocialAuthorCacheService authorCache)
    {
        _http = http;
        _config = config;
        _logger = logger;
        _authorCache = authorCache;
    }

    private static readonly string[] PageScopes =
    [
        "pages_show_list",
        "pages_read_engagement",
        "pages_read_user_content",
        "pages_manage_posts",
        "pages_manage_engagement",
        "pages_messaging",
        "pages_manage_metadata",
        "business_management",
        "read_insights"
    ];

    private static readonly string[] IgExtraScopes =
    [
        "instagram_basic",
        "instagram_content_publish",
        "instagram_manage_comments",
        "instagram_manage_messages"
    ];

    public static IReadOnlyList<string> GetRequiredScopes(int platform)
    {
        if (platform != 3)
            return PageScopes;

        return [.. PageScopes, .. IgExtraScopes];
    }

    public string GetOAuthUrl(string redirectUri)
    {
        var appId = _config["Facebook:AppId"] ?? "";
        var scopes = string.Join(",", new[]
        {
            "public_profile",
            "email",
            "pages_show_list",
            "pages_read_engagement",
            "pages_read_user_content",
            "pages_manage_posts",
            "pages_manage_engagement",
            "pages_messaging",
            "pages_manage_metadata",
            "business_management",
            "instagram_basic",
            "instagram_content_publish",
            "instagram_manage_comments",
            "instagram_manage_messages",
            "read_insights"
        });
        return $"https://www.facebook.com/v21.0/dialog/oauth" +
               $"?client_id={appId}" +
               $"&redirect_uri={Uri.EscapeDataString(redirectUri)}" +
               $"&scope={Uri.EscapeDataString(scopes)}" +
               $"&response_type=code";
    }

    public async Task<MetaTokenHealth> GetTokenHealthAsync(string token)
    {
        if (string.IsNullOrWhiteSpace(token))
            return new MetaTokenHealth(false, null, null, null, [], "Missing access token");

        var appId = _config["Facebook:AppId"];
        var appSecret = _config["Facebook:AppSecret"];
        if (string.IsNullOrWhiteSpace(appId) || string.IsNullOrWhiteSpace(appSecret))
            return new MetaTokenHealth(false, null, null, null, [], "Facebook AppId/AppSecret is not configured");

        var client = _http.CreateClient();
        var appToken = $"{appId}|{appSecret}";
        var url = $"{Graph}/debug_token" +
                  $"?input_token={Uri.EscapeDataString(token)}" +
                  $"&access_token={Uri.EscapeDataString(appToken)}";

        try
        {
            var response = await client.GetAsync(url);
            var body = await response.Content.ReadAsStringAsync();
            if (!response.IsSuccessStatusCode)
                return new MetaTokenHealth(false, null, null, null, [], ExtractFacebookErrorMessage(body));

            using var doc = JsonDocument.Parse(body);
            if (!doc.RootElement.TryGetProperty("data", out var data))
                return new MetaTokenHealth(false, null, null, null, [], "debug_token response does not contain data");

            var isValid = data.TryGetProperty("is_valid", out var valid) && valid.GetBoolean();
            var expiresAt = TryGetUnixTime(data, "expires_at");
            var scopes = new List<string>();

            if (data.TryGetProperty("scopes", out var scopeList) && scopeList.ValueKind == JsonValueKind.Array)
            {
                foreach (var scope in scopeList.EnumerateArray())
                {
                    var value = scope.GetString();
                    if (!string.IsNullOrWhiteSpace(value)) scopes.Add(value);
                }
            }

            if (data.TryGetProperty("granular_scopes", out var granularScopes) && granularScopes.ValueKind == JsonValueKind.Array)
            {
                foreach (var scope in granularScopes.EnumerateArray())
                {
                    if (!scope.TryGetProperty("scope", out var scopeName)) continue;
                    var value = scopeName.GetString();
                    if (!string.IsNullOrWhiteSpace(value)) scopes.Add(value);
                }
            }

            string? errorMessage = null;
            if (!isValid && data.TryGetProperty("error", out var error))
                errorMessage = error.TryGetProperty("message", out var message) ? message.GetString() : error.ToString();

            return new MetaTokenHealth(
                isValid,
                expiresAt,
                data.TryGetProperty("app_id", out var app) ? app.GetString() : null,
                data.TryGetProperty("user_id", out var uid) ? uid.GetString() : null,
                [.. scopes.Distinct(StringComparer.OrdinalIgnoreCase).OrderBy(x => x)],
                errorMessage);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Meta token health check failed");
            return new MetaTokenHealth(false, null, null, null, [], ex.Message);
        }
    }

    private static DateTime? TryGetUnixTime(JsonElement data, string propertyName)
    {
        if (!data.TryGetProperty(propertyName, out var value) || value.ValueKind != JsonValueKind.Number)
            return null;
        if (!value.TryGetInt64(out var unixSeconds) || unixSeconds <= 0)
            return null;
        return DateTimeOffset.FromUnixTimeSeconds(unixSeconds).UtcDateTime;
    }

    public async Task<(string UserToken, List<FacebookPageInfo> Pages)> ExchangeCodeAsync(string code, string redirectUri)
    {
        var client = _http.CreateClient();
        var appId = _config["Facebook:AppId"] ?? "";
        var appSecret = _config["Facebook:AppSecret"] ?? "";

        // 1. Exchange code for user token
        var tokenUrl = $"{Graph}/oauth/access_token" +
                       $"?client_id={appId}&client_secret={appSecret}" +
                       $"&code={Uri.EscapeDataString(code)}" +
                       $"&redirect_uri={Uri.EscapeDataString(redirectUri)}";

        var tokenHttpRes = await client.GetAsync(tokenUrl);
        var tokenRes = await tokenHttpRes.Content.ReadAsStringAsync();
        if (!tokenHttpRes.IsSuccessStatusCode)
        {
            _logger.LogError("Facebook token exchange failed ({Status}): {Body}", (int)tokenHttpRes.StatusCode, tokenRes);
            var fbError = "";
            try { fbError = JsonDocument.Parse(tokenRes).RootElement.GetProperty("error").GetProperty("message").GetString() ?? ""; } catch { }
            throw new Exception(string.IsNullOrEmpty(fbError) ? $"Facebook tráº£ vá» lá»—i {(int)tokenHttpRes.StatusCode}: {tokenRes}" : fbError);
        }
        var tokenDoc = JsonDocument.Parse(tokenRes);
        var userToken = tokenDoc.RootElement.GetProperty("access_token").GetString() ?? "";

        // 2. Get pages list with page tokens. Include Instagram data in the same call
        // to avoid one extra Graph request per page and reduce Meta rate-limit pressure.
        var accountFields = "id,name,access_token,picture{url},instagram_business_account{id,username,profile_picture_url}";
        var pagesUrl = $"{Graph}/me/accounts?access_token={userToken}&fields={Uri.EscapeDataString(accountFields)}";
        var pagesHttpRes = await client.GetAsync(pagesUrl);
        var pagesRes = await pagesHttpRes.Content.ReadAsStringAsync();
        if (!pagesHttpRes.IsSuccessStatusCode)
        {
            _logger.LogError("Facebook /me/accounts failed ({Status}): {Body}", (int)pagesHttpRes.StatusCode, pagesRes);
            var fbErr = ExtractFacebookErrorMessage(pagesRes);
            if (IsFacebookAppRateLimit(pagesRes))
                fbErr = "Meta dang gioi han so request cua ung dung (#4 Application request limit reached). Vui long doi vai phut roi thu ket noi lai; tranh reconnect/refresh lien tuc de khong dot quota nhanh hon.";
            throw new Exception(string.IsNullOrEmpty(fbErr) ? $"Cannot fetch pages list ({(int)pagesHttpRes.StatusCode})" : fbErr);
        }
        var pagesDoc = JsonDocument.Parse(pagesRes);

        var pages = new List<FacebookPageInfo>();
        foreach (var page in pagesDoc.RootElement.GetProperty("data").EnumerateArray())
        {
            var pageId = page.GetProperty("id").GetString() ?? "";
            var pageName = page.TryGetProperty("name", out var n) ? n.GetString() ?? "" : "";
            var pageToken = page.TryGetProperty("access_token", out var t) ? t.GetString() ?? "" : "";
            var picUrl = page.TryGetProperty("picture", out var pic)
                && pic.TryGetProperty("data", out var pd)
                && pd.TryGetProperty("url", out var pu) ? pu.GetString() : null;

            FacebookInstagramInfo? igInfo = null;
            if (page.TryGetProperty("instagram_business_account", out var iba))
            {
                igInfo = new FacebookInstagramInfo(
                    iba.GetProperty("id").GetString() ?? "",
                    iba.TryGetProperty("username", out var un) ? un.GetString() ?? "" : "",
                    iba.TryGetProperty("profile_picture_url", out var pp) ? pp.GetString() : null
                );
            }

            pages.Add(new FacebookPageInfo(pageId, pageName, pageToken, picUrl, igInfo));
        }

        return (userToken, pages);
    }

    // â"€â"€ Posts â"€â"€

    public async Task<List<FacebookPost>> GetPagePostsAsync(string pageId, string pageToken, int limit = 25)
    {
        var client = _http.CreateClient();
        var url = $"{Graph}/{pageId}/feed" +
                  $"?access_token={pageToken}" +
                  $"&fields=id,message,story,permalink_url,created_time,likes.limit(0).summary(true),comments.limit(0).summary(true)" +
                  $"&limit={limit}";
        try
        {
            var res = await client.GetStringAsync(url);
            var doc = JsonDocument.Parse(res);
            var posts = new List<FacebookPost>();
            if (!doc.RootElement.TryGetProperty("data", out var data)) return posts;
            foreach (var p in data.EnumerateArray())
            {
                posts.Add(new FacebookPost(
                    p.GetProperty("id").GetString() ?? "",
                    p.TryGetProperty("message", out var m) ? m.GetString() : null,
                    p.TryGetProperty("story", out var s) ? s.GetString() : null,
                    null,
                    p.TryGetProperty("likes", out var l) && l.TryGetProperty("summary", out var ls) && ls.TryGetProperty("total_count", out var lc) ? lc.GetInt64() : 0,
                    p.TryGetProperty("comments", out var c) && c.TryGetProperty("summary", out var cs) && cs.TryGetProperty("total_count", out var cc) ? cc.GetInt64() : 0,
                    p.TryGetProperty("permalink_url", out var pl) ? pl.GetString() : null,
                    p.TryGetProperty("created_time", out var ct) ? DateTime.Parse(ct.GetString() ?? "") : DateTime.UtcNow
                ));
            }
            return posts;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to get posts for page {PageId}", pageId);
            return [];
        }
    }

    // â"€â"€ Comments â"€â"€

    public async Task<bool> PostExistsAsync(string pageToken, string postId)
    {
        var client = _http.CreateClient();
        try
        {
            var res = await client.GetAsync($"{Graph}/{postId}?fields=id&access_token={Uri.EscapeDataString(pageToken)}");
            return res.IsSuccessStatusCode;
        }
        catch
        {
            return false;
        }
    }

    public async Task<bool> DeletePostAsync(string pageToken, string postId)
    {
        var client = _http.CreateClient();
        try
        {
            var res = await client.DeleteAsync($"{Graph}/{postId}?access_token={Uri.EscapeDataString(pageToken)}");
            return res.IsSuccessStatusCode;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to delete Facebook post {PostId}", postId);
            return false;
        }
    }

    public async Task<List<FacebookComment>> GetPostCommentsAsync(string pageToken, string postId, string pageId = "")
    {
        var client = _http.CreateClient();
        var fields = FacebookCommentFields;
        var topLevelUrl = $"{Graph}/{postId}/comments" +
                  $"?access_token={Uri.EscapeDataString(pageToken)}" +
                  $"&fields={Uri.EscapeDataString(fields)}" +
                  $"&filter=toplevel&order=reverse_chronological&limit=100";
        var streamUrl = $"{Graph}/{postId}/comments" +
                  $"?access_token={Uri.EscapeDataString(pageToken)}" +
                  $"&fields={Uri.EscapeDataString(fields)}" +
                  $"&filter=stream&order=chronological&limit=100";

        var topLevelComments = await FetchFacebookCommentsPageAsync(client, topLevelUrl, postId, pageToken);
        var streamComments = await FetchFacebookCommentsPageAsync(client, streamUrl, postId, pageToken);
        var allComments = MergeFacebookComments([.. topLevelComments, .. streamComments]);
        var allById = allComments.ToDictionary(c => c.Id);

        var comments = topLevelComments.Count > 0
            ? topLevelComments
            : allComments.Where(c => string.IsNullOrWhiteSpace(c.ParentId) || !allById.ContainsKey(c.ParentId)).ToList();

        var replyTasks = comments.Select(async (c, i) =>
        {
            try
            {
                var streamReplies = allComments.Where(item => item.ParentId == c.Id).ToList();
                var edgeReplies = await GetCommentRepliesAsync(client, pageToken, c.Id);
                return (i, MergeFacebookComments([.. streamReplies, .. edgeReplies]));
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Could not fetch replies for comment {CommentId}", c.Id);
                return (i, allComments.Where(item => item.ParentId == c.Id).ToList());
            }
        });
        var allReplies = await Task.WhenAll(replyTasks);
        foreach (var (i, replies) in allReplies)
            comments[i] = comments[i] with { Replies = replies };

        comments = await BackfillFacebookCommentAuthorsAsync(client, pageToken, MergeFacebookComments(comments), pageId);
        return EnrichFacebookCommentAuthorsAsync(comments, pageId);
    }

    private async Task<List<FacebookComment>> GetCommentRepliesAsync(HttpClient client, string pageToken, string commentId)
    {
        var fields = FacebookCommentFields;
        var url = $"{Graph}/{commentId}/comments" +
                  $"?access_token={Uri.EscapeDataString(pageToken)}" +
                  $"&fields={Uri.EscapeDataString(fields)}" +
                  $"&order=chronological&limit=100";
        return await FetchFacebookCommentsPageAsync(client, url, commentId, pageToken);
    }

    private static List<FacebookComment> MergeFacebookComments(IEnumerable<FacebookComment> comments)
        => comments
            .GroupBy(c => c.Id)
            .Select(g =>
            {
                var first = g.First();
                var replies = MergeFacebookComments(g.SelectMany(c => c.Replies ?? []));
                return first with { Replies = replies.Count > 0 ? replies : first.Replies };
            })
            .OrderBy(c => c.CreatedTime)
            .ToList();

    // Merges webhook-cached author names/pictures into comments.
    // Meta Graph API returns 403 for /{userId}?fields=name with page tokens on comment authors,
    // so no further profile lookup is done — only the cache and the from{id,name} field are used.
    private List<FacebookComment> EnrichFacebookCommentAuthorsAsync(List<FacebookComment> comments, string pageId = "")
    {
        if (string.IsNullOrWhiteSpace(pageId)) return comments;

        FacebookComment MergeCache(FacebookComment comment)
        {
            var cached = !string.IsNullOrWhiteSpace(comment.FromId)
                ? _authorCache.TryGet(pageId, comment.FromId)
                : null;
            cached ??= _authorCache.TryGetCommentAuthor(pageId, comment.Id);
            if (cached == null)
                return comment with { Replies = comment.Replies?.Select(MergeCache).ToList() };
            return comment with
            {
                FromId = string.IsNullOrWhiteSpace(comment.FromId) ? cached.ActorId : comment.FromId,
                FromName = string.IsNullOrWhiteSpace(comment.FromName) ? cached.Name : comment.FromName,
                FromPicture = string.IsNullOrWhiteSpace(comment.FromPicture) ? cached.Picture : comment.FromPicture,
                Replies = comment.Replies?.Select(MergeCache).ToList()
            };
        }

        return comments.Select(MergeCache).ToList();
    }

    private async Task<List<FacebookComment>> BackfillFacebookCommentAuthorsAsync(
        HttpClient client, string pageToken, List<FacebookComment> comments, string pageId = "")
    {
        // Only backfill comments where from.id itself is missing — if we already have from.id
        // but not from.name, re-fetching won't help because Meta restricts from.name
        // for page comment authors via page token (privacy policy).
        var flattened = comments.SelectMany(FlattenFacebookCommentTree)
            .Where(c => string.IsNullOrWhiteSpace(c.FromId))
            .GroupBy(c => c.Id)
            .Select(g => g.First())
            .ToList();

        if (flattened.Count == 0) return comments;

        var fetched = new Dictionary<string, FacebookComment>();
        var fetchedLock = new object();
        var tasks = flattened.Select(async comment =>
        {
            try
            {
                var better = await TryFetchCommentDetailAsync(client, pageToken, comment.Id);
                if (better == null) return;
                lock (fetchedLock)
                    fetched[comment.Id] = better;
            }
            catch (Exception ex)
            {
                _logger.LogDebug(ex, "Could not backfill Facebook comment author for {CommentId}", comment.Id);
            }
        });
        await Task.WhenAll(tasks);

        FacebookComment Apply(FacebookComment comment)
        {
            if (!fetched.TryGetValue(comment.Id, out var better))
                return comment with { Replies = comment.Replies?.Select(Apply).ToList() };

            var mergedId = string.IsNullOrWhiteSpace(comment.FromId) ? better.FromId : comment.FromId;
            var mergedName = string.IsNullOrWhiteSpace(comment.FromName) ? better.FromName : comment.FromName;
            var mergedPicture = string.IsNullOrWhiteSpace(comment.FromPicture) ? better.FromPicture : comment.FromPicture;

            // Save newly discovered author data to cache
            if (!string.IsNullOrWhiteSpace(pageId) && !string.IsNullOrWhiteSpace(mergedId)
                && (!string.IsNullOrWhiteSpace(mergedName) || !string.IsNullOrWhiteSpace(mergedPicture)))
            {
                _authorCache.Upsert(pageId, mergedId, mergedName, mergedPicture, "graph");
            }

            return comment with
            {
                Message = string.IsNullOrWhiteSpace(comment.Message) ? better.Message : comment.Message,
                FromId = mergedId,
                FromName = mergedName,
                FromPicture = mergedPicture,
                ParentId = string.IsNullOrWhiteSpace(comment.ParentId) ? better.ParentId : comment.ParentId,
                Replies = comment.Replies?.Select(Apply).ToList()
            };
        }

        return comments.Select(Apply).ToList();
    }

    private async Task<FacebookComment?> TryFetchCommentDetailAsync(HttpClient client, string pageToken, string commentId)
    {
        var fieldVariants = new[]
        {
            FacebookCommentFields,
            "id,message,is_hidden,created_time,like_count,parent{id},from",
            "id,message,is_hidden,created_time,like_count,parent{id},from{id,name,picture{url}}",
            "id,message,is_hidden,created_time,like_count,parent{id},from{id,name,picture.width(96).height(96)}"
        };

        FacebookComment? best = null;
        foreach (var fields in fieldVariants)
        {
            try
            {
                var url = $"{Graph}/{Uri.EscapeDataString(commentId)}" +
                          $"?fields={Uri.EscapeDataString(fields)}" +
                          $"&access_token={Uri.EscapeDataString(pageToken)}";
                var response = await client.GetAsync(url);
                var body = await response.Content.ReadAsStringAsync();
                if (!response.IsSuccessStatusCode)
                {
                    _logger.LogDebug("Comment detail fallback failed for {CommentId}: {Status} {Body}", commentId, response.StatusCode, body);
                    continue;
                }

                using var doc = JsonDocument.Parse(body);
                var parsed = ParseComment(doc.RootElement, pageToken);
                best ??= parsed;
                if (!string.IsNullOrWhiteSpace(parsed.FromId) || !string.IsNullOrWhiteSpace(parsed.FromName))
                    return parsed;
            }
            catch (Exception ex)
            {
                _logger.LogDebug(ex, "Comment detail fallback exception for {CommentId}", commentId);
            }
        }

        return best;
    }

    public async Task<object> GetPostCommentsDebugAsync(string pageToken, string postId)
    {
        var client = _http.CreateClient();
        var fieldVariants = new[]
        {
            FacebookCommentFields,
            "id,message,created_time,from",
            "id,message,created_time,from{id,name,picture{url}}",
            "id,message,created_time,from{id,name,picture.width(96).height(96)}"
        };

        var results = new List<object>();
        foreach (var fields in fieldVariants)
        {
            var url = $"{Graph}/{Uri.EscapeDataString(postId)}/comments" +
                      $"?access_token={Uri.EscapeDataString(pageToken)}" +
                      $"&fields={Uri.EscapeDataString(fields)}" +
                      $"&filter=stream&order=chronological&limit=10";
            var response = await client.GetAsync(url);
            var body = await response.Content.ReadAsStringAsync();
            object parsed;
            try
            {
                using var doc = JsonDocument.Parse(body);
                parsed = doc.RootElement.Clone();
            }
            catch
            {
                parsed = body;
            }

            results.Add(new
            {
                fields,
                status = (int)response.StatusCode,
                ok = response.IsSuccessStatusCode,
                body = parsed
            });
        }

        return new
        {
            graphVersion = Graph,
            postId,
            testedAtUtc = DateTime.UtcNow,
            results
        };
    }

    public async Task<object> GetCommentDebugAsync(string pageToken, string commentId)
    {
        var client = _http.CreateClient();
        var fieldVariants = new[]
        {
            FacebookCommentFields,
            "id,message,created_time,from",
            "id,message,created_time,from{id,name,picture{url}}",
            "id,message,created_time,from{id,name,picture.width(96).height(96)}"
        };

        var results = new List<object>();
        foreach (var fields in fieldVariants)
        {
            var url = $"{Graph}/{Uri.EscapeDataString(commentId)}" +
                      $"?access_token={Uri.EscapeDataString(pageToken)}" +
                      $"&fields={Uri.EscapeDataString(fields)}";
            var response = await client.GetAsync(url);
            var body = await response.Content.ReadAsStringAsync();
            object parsed;
            try
            {
                using var doc = JsonDocument.Parse(body);
                parsed = doc.RootElement.Clone();
            }
            catch
            {
                parsed = body;
            }
            results.Add(new
            {
                fields,
                status = (int)response.StatusCode,
                ok = response.IsSuccessStatusCode,
                body = parsed
            });
        }

        return new
        {
            graphVersion = Graph,
            commentId,
            testedAtUtc = DateTime.UtcNow,
            results
        };
    }

    private static IEnumerable<FacebookComment> FlattenFacebookCommentTree(FacebookComment comment)
    {
        yield return comment;
        foreach (var reply in comment.Replies ?? [])
        {
            foreach (var nested in FlattenFacebookCommentTree(reply))
                yield return nested;
        }
    }

    private async Task<List<FacebookComment>> FetchFacebookCommentsPageAsync(HttpClient client, string initialUrl, string ownerId, string? pageToken = null)
    {
        var comments = new List<FacebookComment>();
        var nextUrl = initialUrl;

        while (!string.IsNullOrWhiteSpace(nextUrl))
        {
            var response = await client.GetAsync(nextUrl);
            var res = await response.Content.ReadAsStringAsync();
            if (!response.IsSuccessStatusCode)
            {
                _logger.LogWarning("Facebook comments API error for {OwnerId}: {StatusCode} {Body}", ownerId, response.StatusCode, res);
                throw new InvalidOperationException(ExtractFacebookErrorMessage(res));
            }

            using var doc = JsonDocument.Parse(res);
            if (doc.RootElement.TryGetProperty("data", out var data))
            {
                foreach (var c in data.EnumerateArray())
                {
                    var comment = ParseComment(c, pageToken);
                    if (string.IsNullOrWhiteSpace(comment.FromId) && _logger.IsEnabled(LogLevel.Information))
                    {
                        var hasFrom = c.TryGetProperty("from", out _);
                        _logger.LogInformation("Meta comment missing from.id. Owner={OwnerId} Comment={CommentId} HasFromField={HasFrom}", ownerId, comment.Id, hasFrom);
                    }
                    else if (string.IsNullOrWhiteSpace(comment.FromName) && _logger.IsEnabled(LogLevel.Debug))
                        _logger.LogDebug("Meta comment has from.id but no from.name (Meta privacy). Owner={OwnerId} Comment={CommentId} FromId={FromId}", ownerId, comment.Id, comment.FromId);
                    comments.Add(comment);
                }
            }

            nextUrl = null;
            if (doc.RootElement.TryGetProperty("paging", out var paging) &&
                paging.TryGetProperty("next", out var next) &&
                next.ValueKind == JsonValueKind.String)
            {
                nextUrl = next.GetString();
            }
        }

        return comments
            .GroupBy(c => c.Id)
            .Select(g => g.First())
            .ToList();
    }

    private static FacebookComment ParseComment(JsonElement c, string? pageToken = null)
    {
        var from = c.TryGetProperty("from", out var f) ? f : default;
        var fromId = from.ValueKind != JsonValueKind.Undefined && from.TryGetProperty("id", out var fi) ? fi.GetString() : null;
        var fromName = from.ValueKind != JsonValueKind.Undefined && from.TryGetProperty("name", out var fn) ? fn.GetString() : null;
        var fromPicture = from.ValueKind != JsonValueKind.Undefined ? ExtractPictureUrl(from) : null;
        var hidden = c.TryGetProperty("is_hidden", out var ih) && ih.GetBoolean();
        var likeCount = c.TryGetProperty("like_count", out var lk) ? lk.GetInt64() : 0;
        var parentId = c.TryGetProperty("parent", out var parent) && parent.TryGetProperty("id", out var pi) ? pi.GetString() : null;
        var replies = new List<FacebookComment>();
        if (c.TryGetProperty("replies", out var rep) && rep.TryGetProperty("data", out var repData))
            foreach (var r in repData.EnumerateArray())
                replies.Add(ParseComment(r, pageToken));
        return new FacebookComment(
            c.GetProperty("id").GetString() ?? "",
            c.TryGetProperty("message", out var m) ? m.GetString() : null,
            hidden,
            c.TryGetProperty("created_time", out var ct) ? DateTime.Parse(ct.GetString() ?? "") : DateTime.UtcNow,
            fromId, fromName, fromPicture, replies, likeCount, parentId
        );
    }

    private static string? ExtractPictureUrl(JsonElement owner)
    {
        if (!owner.TryGetProperty("picture", out var pic)) return null;
        if (pic.TryGetProperty("data", out var pd) && pd.TryGetProperty("url", out var pu))
            return pu.GetString();
        if (pic.TryGetProperty("url", out var directUrl))
            return directUrl.GetString();
        return null;
    }

    private static async Task<string?> TryResolveFacebookPictureUrlAsync(HttpClient client, string pageToken, string profileId)
    {
        try
        {
            var url = $"{Graph}/{Uri.EscapeDataString(profileId)}/picture" +
                      $"?redirect=false&type=square&height=96&width=96" +
                      $"&access_token={Uri.EscapeDataString(pageToken)}";
            var response = await client.GetAsync(url);
            if (!response.IsSuccessStatusCode) return null;

            using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
            if (doc.RootElement.TryGetProperty("data", out var data) &&
                data.TryGetProperty("url", out var pictureUrl) &&
                pictureUrl.ValueKind == JsonValueKind.String)
            {
                return pictureUrl.GetString();
            }
        }
        catch
        {
            return null;
        }

        return null;
    }

    public async Task<Dictionary<string, long>> GetPostCommentCountsAsync(string pageToken, IEnumerable<string> postIds)
    {
        var ids = postIds
            .Where(id => !string.IsNullOrWhiteSpace(id))
            .Select(id => id.Trim())
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Take(100)
            .ToList();
        var result = ids.ToDictionary(id => id, _ => 0L, StringComparer.OrdinalIgnoreCase);
        if (ids.Count == 0) return result;

        var client = _http.CreateClient();
        foreach (var chunk in ids.Chunk(50))
        {
            var batch = chunk
                .Select(id => new
                {
                    method = "GET",
                    relative_url = $"{Uri.EscapeDataString(id)}/comments?limit=0&summary=true&filter=stream"
                })
                .ToList();
            var payload = new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["access_token"] = pageToken,
                ["batch"] = JsonSerializer.Serialize(batch)
            });

            try
            {
                var response = await client.PostAsync(Graph, payload);
                var body = await response.Content.ReadAsStringAsync();
                if (!response.IsSuccessStatusCode)
                {
                    _logger.LogWarning("Facebook batch comment count error: {Status} {Body}", response.StatusCode, body);
                    continue;
                }

                using var doc = JsonDocument.Parse(body);
                if (doc.RootElement.ValueKind != JsonValueKind.Array) continue;
                var responses = doc.RootElement.EnumerateArray().ToList();
                for (var i = 0; i < responses.Count && i < chunk.Length; i++)
                {
                    if (!responses[i].TryGetProperty("code", out var code) || code.GetInt32() < 200 || code.GetInt32() >= 300)
                        continue;
                    if (!responses[i].TryGetProperty("body", out var responseBody) || responseBody.ValueKind != JsonValueKind.String)
                        continue;

                    using var itemDoc = JsonDocument.Parse(responseBody.GetString() ?? "{}");
                    if (itemDoc.RootElement.TryGetProperty("summary", out var summary)
                        && summary.TryGetProperty("total_count", out var total)
                        && total.TryGetInt64(out var count))
                    {
                        result[chunk[i]] = count;
                    }
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Facebook batch comment count failed");
            }
        }

        return result;
    }

    private static async Task<(string? Name, string? Picture)> TryResolveMessengerProfileAsync(
        HttpClient client, string pageToken, string profileId)
    {
        var fieldSets = new[]
        {
            "id,name,first_name,last_name,username,profile_pic,profile_picture_url,picture.width(96).height(96)",
            "id,name,first_name,last_name,profile_pic",
            "id,name,username,profile_picture_url",
            "id,name,picture.width(96).height(96)"
        };

        foreach (var fields in fieldSets)
        {
            try
            {
                var url = $"{Graph}/{Uri.EscapeDataString(profileId)}" +
                          $"?fields={Uri.EscapeDataString(fields)}" +
                          $"&access_token={Uri.EscapeDataString(pageToken)}";
                var response = await client.GetAsync(url);
                if (!response.IsSuccessStatusCode) continue;

                using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
                var root = doc.RootElement;
                var name = ExtractProfileName(root);
                var picture = ExtractProfilePicture(root);
                if (!string.IsNullOrWhiteSpace(name) || !string.IsNullOrWhiteSpace(picture))
                    return (name, picture);
            }
            catch
            {
                // Some profile fields are only valid for Messenger PSID or IGSID.
                // Try the next supported field set before giving up.
            }
        }

        return (null, await TryResolveFacebookPictureUrlAsync(client, pageToken, profileId));
    }

    private static string? ExtractProfileName(JsonElement root)
    {
        if (root.TryGetProperty("name", out var name) && name.ValueKind == JsonValueKind.String)
            return name.GetString();
        if (root.TryGetProperty("username", out var username) && username.ValueKind == JsonValueKind.String)
            return username.GetString();

        var first = root.TryGetProperty("first_name", out var firstName) && firstName.ValueKind == JsonValueKind.String
            ? firstName.GetString()
            : null;
        var last = root.TryGetProperty("last_name", out var lastName) && lastName.ValueKind == JsonValueKind.String
            ? lastName.GetString()
            : null;
        var full = string.Join(' ', new[] { first, last }.Where(x => !string.IsNullOrWhiteSpace(x)));
        return string.IsNullOrWhiteSpace(full) ? null : full;
    }

    private static string? ExtractProfilePicture(JsonElement root)
    {
        if (root.TryGetProperty("profile_pic", out var profilePic) && profilePic.ValueKind == JsonValueKind.String)
            return profilePic.GetString();
        if (root.TryGetProperty("profile_picture_url", out var profilePictureUrl) &&
            profilePictureUrl.ValueKind == JsonValueKind.String)
            return profilePictureUrl.GetString();
        return ExtractPictureUrl(root);
    }

    private static string ExtractFacebookErrorMessage(string json)
    {
        try
        {
            using var doc = JsonDocument.Parse(json);
            if (doc.RootElement.TryGetProperty("error", out var error))
            {
                if (error.TryGetProperty("message", out var message)) return message.GetString() ?? "Facebook API error";
                if (error.TryGetProperty("error_user_msg", out var userMessage)) return userMessage.GetString() ?? "Facebook API error";
            }
        }
        catch { }
        return string.IsNullOrWhiteSpace(json) ? "Facebook API error" : json;
    }

    private static bool IsFacebookAppRateLimit(string json)
    {
        try
        {
            using var doc = JsonDocument.Parse(json);
            if (!doc.RootElement.TryGetProperty("error", out var error)) return false;
            return error.TryGetProperty("code", out var code)
                && code.ValueKind == JsonValueKind.Number
                && code.GetInt32() == 4;
        }
        catch
        {
            return json.Contains("Application request limit reached", StringComparison.OrdinalIgnoreCase)
                || json.Contains("\"code\":4", StringComparison.OrdinalIgnoreCase);
        }
    }

    public async Task<string?> ReplyToCommentAsync(string pageToken, string commentId, string message)
    {
        var client = _http.CreateClient();
        var url = $"{Graph}/{commentId}/comments";
        var payload = new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["message"] = message,
            ["access_token"] = pageToken
        });
        try
        {
            var res = await client.PostAsync(url, payload);
            var body = await res.Content.ReadAsStringAsync();
            if (!res.IsSuccessStatusCode)
                throw new InvalidOperationException(ExtractFacebookErrorMessage(body));
            using var doc = JsonDocument.Parse(body);
            return doc.RootElement.TryGetProperty("id", out var id) ? id.GetString() : null;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to reply to comment {CommentId}", commentId);
            throw;
        }
    }

    public async Task<bool> HideCommentAsync(string pageToken, string commentId, bool hide)
    {
        var client = _http.CreateClient();
        var url = $"{Graph}/{commentId}";
        var payload = new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["is_hidden"] = hide ? "true" : "false",
            ["access_token"] = pageToken
        });
        try
        {
            var res = await client.PostAsync(url, payload);
            return res.IsSuccessStatusCode;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to {Action} comment {CommentId}", hide ? "hide" : "unhide", commentId);
            return false;
        }
    }

    public async Task<bool> DeleteCommentAsync(string pageToken, string commentId)
    {
        var client = _http.CreateClient();
        try
        {
            var res = await client.DeleteAsync($"{Graph}/{commentId}?access_token={Uri.EscapeDataString(pageToken)}");
            return res.IsSuccessStatusCode;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to delete comment {CommentId}", commentId);
            return false;
        }
    }

    // â"€â"€ Messenger â"€â"€

    public async Task<List<FacebookConversation>> GetConversationsAsync(string pageId, string pageToken)
    {
        var client = _http.CreateClient();
        var url = $"{Graph}/{pageId}/conversations" +
                  $"?access_token={pageToken}" +
                  $"&fields={Uri.EscapeDataString("id,snippet,updated_time,unread_count,participants{id,name,picture{url},profile_pic}")}" +
                  $"&limit=50";
        var response = await client.GetAsync(url);
        var body = await response.Content.ReadAsStringAsync();
        if (!response.IsSuccessStatusCode)
        {
            var msg = ExtractFacebookErrorMessage(body);
            _logger.LogWarning("Facebook Messenger conversations unavailable for page {PageId}: {Status} â€” {Message}", pageId, response.StatusCode, msg);
            throw new InvalidOperationException(msg);
        }
        var doc = JsonDocument.Parse(body);
        var list = new List<FacebookConversation>();
        if (!doc.RootElement.TryGetProperty("data", out var data)) return list;
        // BÆ°á»›c 1: parse danh sÃ¡ch há»™i thoáº¡i, chÆ°a cÃ³ áº£nh thÃ¬ ghi nháº­n pid Ä‘á»ƒ fetch sau
        var rawList = new List<(string id, string? snippet, DateTime updated, string? pid, string? pname, string? ppic, int unread)>();
        foreach (var conv in data.EnumerateArray())
        {
            string? pid = null, pname = null, ppic = null;
            if (conv.TryGetProperty("participants", out var parts) && parts.TryGetProperty("data", out var pdata))
            {
                foreach (var part in pdata.EnumerateArray())
                {
                    var partId = part.TryGetProperty("id", out var pi) ? pi.GetString() : null;
                    if (partId == pageId) continue;
                    pid = partId;
                    pname = part.TryGetProperty("name", out var pn) ? pn.GetString() : null;
                    ppic = part.TryGetProperty("profile_pic", out var profilePic) && profilePic.ValueKind == JsonValueKind.String
                        ? profilePic.GetString()
                        : null;
                    var hasProfilePicField = part.TryGetProperty("profile_pic", out _);
                    var hasPictureField = part.TryGetProperty("picture", out var pp2);
                    if (string.IsNullOrWhiteSpace(ppic) && hasPictureField)
                    {
                        var pp = pp2;
                        if (pp.TryGetProperty("data", out var ppd) && ppd.TryGetProperty("url", out var ppu))
                            ppic = ppu.GetString();
                        else if (pp.TryGetProperty("url", out var directUrl))
                            ppic = directUrl.GetString();
                    }
                    _logger.LogInformation("[ConvParticipant] pageId={PageId} pid={Pid} name={Name} profile_pic_field={HasProfilePic} picture_field={HasPicture} resolved_ppic={Ppic} rawPart={RawPart}",
                        pageId, partId, pname, hasProfilePicField, hasPictureField, ppic ?? "(null)", part.GetRawText());
                }
            }
            rawList.Add((
                conv.GetProperty("id").GetString() ?? "",
                conv.TryGetProperty("snippet", out var sn) ? sn.GetString() : null,
                conv.TryGetProperty("updated_time", out var ut) ? DateTime.Parse(ut.GetString() ?? "") : DateTime.UtcNow,
                pid, pname, ppic,
                conv.TryGetProperty("unread_count", out var uc) ? uc.GetInt32() : 0
            ));
        }

        // BÆ°á»›c 2: vá»›i nhá»¯ng participant chÆ°a cÃ³ áº£nh, gá»i API redirect=false Ä‘á»ƒ láº¥y URL CDN thá»±c táº¿
        // redirect=false â†’ tráº£ vá» JSON {data:{url,is_silhouette}} thay vÃ¬ redirect, trÃ¡nh browser load URL lá»—i
        // Look up participants missing name OR picture — names and pictures from participants{} fields
        // may both be absent for some users. Cache prevents repeated 403s.
        var missingPids = rawList
            .Where(c => c.pid != null && (string.IsNullOrWhiteSpace(c.pname) || string.IsNullOrWhiteSpace(c.ppic)))
            .Select(c => c.pid!)
            .Distinct()
            .ToList();

        var profileMap = new Dictionary<string, (string? Name, string? Picture)>();
        if (missingPids.Count > 0)
        {
            // Check cache first. Only skip API retry if we already explicitly called the API
            // (source == "messenger-api") or the picture is already known.
            // Entries from participants{} parsing have source="messenger" and may lack picture.
            var stillMissing = new List<string>();
            foreach (var pid2 in missingPids)
            {
                var cached = _authorCache.TryGet(pageId, pid2);
                if (cached != null && (cached.Picture != null || cached.Source == "messenger-api"))
                    profileMap[pid2] = (cached.Name, cached.Picture);
                else
                    stillMissing.Add(pid2);
            }

            if (stillMissing.Count > 0)
            {
                var profileFetches = stillMissing.Select(async pid2 =>
                    (pid2, profile: await TryResolveMessengerProfileAsync(client, pageToken, pid2)));
                foreach (var (pid2, profile) in await Task.WhenAll(profileFetches))
                {
                    // Always cache with source="messenger-api" — marks that we explicitly tried the API.
                    // Null name/picture means "tried, got 403/400, don't retry".
                    _authorCache.Upsert(pageId, pid2, profile.Name, profile.Picture, "messenger-api");
                    if (profile.Name != null || profile.Picture != null)
                        profileMap[pid2] = profile;
                }
            }
        }

        // Save participants that already had full data to cache
        foreach (var c in rawList.Where(r => r.pid != null && (!string.IsNullOrWhiteSpace(r.pname) || !string.IsNullOrWhiteSpace(r.ppic))))
            _authorCache.Upsert(pageId, c.pid!, c.pname, c.ppic, "messenger");

        // Bước 3: ghép kết quả
        foreach (var c in rawList)
        {
            var profile = c.pid != null && profileMap.TryGetValue(c.pid, out var foundProfile)
                ? foundProfile
                : default;
            var finalName = string.IsNullOrWhiteSpace(c.pname) ? profile.Name : c.pname;
            var finalPic = string.IsNullOrWhiteSpace(c.ppic) ? profile.Picture : c.ppic;
            list.Add(new FacebookConversation(c.id, c.snippet, c.updated, c.pid, finalName, finalPic, c.unread));
        }
        return list;
    }

    public async Task<List<FacebookMessage>> GetConversationMessagesAsync(string pageId, string pageToken, string conversationId)
    {
        var client = _http.CreateClient();
        var url = $"{Graph}/{conversationId}/messages" +
                  $"?access_token={pageToken}" +
                  $"&fields=id,message,created_time,from" +
                  $"&limit=50";
        var response = await client.GetAsync(url);
        var body = await response.Content.ReadAsStringAsync();
        if (!response.IsSuccessStatusCode)
        {
            var msg = ExtractFacebookErrorMessage(body);
            _logger.LogError("Facebook Messenger messages API error for {ConversationId}: {Status} â€” {Message}", conversationId, response.StatusCode, msg);
            throw new InvalidOperationException(msg);
        }
        var doc = JsonDocument.Parse(body);
        var rawList = new List<(string Id, string? Message, DateTime Created, string? FromId, string? FromName)>();
        if (!doc.RootElement.TryGetProperty("data", out var data)) return [];
        foreach (var msg in data.EnumerateArray())
        {
            var from = msg.TryGetProperty("from", out var f) ? f : default;
            var fromId = from.ValueKind != JsonValueKind.Undefined && from.TryGetProperty("id", out var fi) ? fi.GetString() : null;
            var fromName = from.ValueKind != JsonValueKind.Undefined && from.TryGetProperty("name", out var fn) ? fn.GetString() : null;
            rawList.Add((
                msg.GetProperty("id").GetString() ?? "",
                msg.TryGetProperty("message", out var m) ? m.GetString() : null,
                msg.TryGetProperty("created_time", out var ct) ? DateTime.Parse(ct.GetString() ?? "") : DateTime.UtcNow,
                fromId,
                fromName
            ));
        }

        // Save senders that already have name from Graph (from{id,name} is returned by messages API)
        foreach (var m in rawList.Where(m => m.FromId != null && m.FromId != pageId && !string.IsNullOrWhiteSpace(m.FromName)))
            _authorCache.Upsert(pageId, m.FromId!, m.FromName, null, "messenger");

        // Only look up senders whose name is missing — avoid wasteful 403s for senders already resolved
        var profileIds = rawList
            .Where(m => !string.IsNullOrWhiteSpace(m.FromId) && m.FromId != pageId && string.IsNullOrWhiteSpace(m.FromName))
            .Select(m => m.FromId!)
            .Distinct()
            .ToList();
        var profiles = new Dictionary<string, (string? Name, string? Picture)>();
        if (profileIds.Count > 0)
        {
            var stillMissing = new List<string>();
            foreach (var id in profileIds)
            {
                var cached = _authorCache.TryGet(pageId, id);
                if (cached?.Name != null)
                    profiles[id] = (cached.Name, cached.Picture);
                else
                    stillMissing.Add(id);
            }

            if (stillMissing.Count > 0)
            {
                var profileFetches = stillMissing.Select(async id =>
                    (id, profile: await TryResolveMessengerProfileAsync(client, pageToken, id)));
                foreach (var (id, profile) in await Task.WhenAll(profileFetches))
                {
                    if (profile.Name != null || profile.Picture != null)
                    {
                        profiles[id] = profile;
                        _authorCache.Upsert(pageId, id, profile.Name, profile.Picture, "messenger");
                    }
                }
            }
        }

        var list = rawList.Select(m =>
        {
            var profile = m.FromId != null && profiles.TryGetValue(m.FromId, out var found)
                ? found
                : default;
            return new FacebookMessage(
                m.Id,
                m.Message,
                m.Created,
                m.FromId,
                string.IsNullOrWhiteSpace(m.FromName) ? profile.Name : m.FromName,
                m.FromId == pageId,
                profile.Picture);
        }).ToList();
        return [.. list.OrderBy(x => x.CreatedTime)];
    }

    public async Task<bool> SendMessageAsync(string pageId, string pageToken, string recipientId, string message)
    {
        var client = _http.CreateClient();
        var url = $"{Graph}/{pageId}/messages";
        var payload = new
        {
            recipient = new { id = recipientId },
            message = new { text = message },
            messaging_type = "RESPONSE"
        };
        try
        {
            var res = await client.PostAsJsonAsync($"{url}?access_token={pageToken}", payload);
            return res.IsSuccessStatusCode;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to send message from page {PageId} to {RecipientId}", pageId, recipientId);
            return false;
        }
    }

    // â"€â"€ Post Management â"€â"€

    public async Task<bool> DeleteFbPostAsync(string fbPostId, string pageToken)
    {
        var client = _http.CreateClient();
        var url = $"{Graph}/{fbPostId}?access_token={pageToken}";
        try
        {
            var res = await client.DeleteAsync(url);
            return res.IsSuccessStatusCode;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to delete Facebook post {PostId}", fbPostId);
            return false;
        }
    }

    public async Task<Dictionary<string, bool>> VerifyFbPostsExistAsync(IEnumerable<string> fbPostIds, string pageToken)
    {
        var client = _http.CreateClient();
        var result = new Dictionary<string, bool>();
        var ids = fbPostIds.Where(id => !string.IsNullOrEmpty(id)).Distinct().ToList();
        if (ids.Count == 0) return result;

        // Use Facebook Batch API to check all at once
        var batch = ids.Select(id => new { method = "GET", relative_url = $"{id}?fields=id" }).ToList();
        var batchJson = JsonSerializer.Serialize(batch);
        var payload = new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["access_token"] = pageToken,
            ["batch"] = batchJson
        });

        try
        {
            var res = await client.PostAsync(Graph, payload);
            var body = await res.Content.ReadAsStringAsync();
            var doc = JsonDocument.Parse(body);
            var arr = doc.RootElement.EnumerateArray().ToList();
            for (int i = 0; i < ids.Count && i < arr.Count; i++)
            {
                var statusCode = arr[i].TryGetProperty("code", out var c) ? c.GetInt32() : 0;
                result[ids[i]] = statusCode == 200;
            }
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to batch-verify Facebook posts");
            foreach (var id in ids) result[id] = false; // unknown on error â€” treat as missing, not exists
        }
        return result;
    }

    // â"€â"€ Page Insights â"€â"€

    public async Task<List<Dictionary<string, object>>> GetPageInsightsAsync(
        string pageId, string pageToken, string since, string until)
    {
        var client = _http.CreateClient();
        var metrics = "page_fans,page_fan_adds,page_fan_removes," +
                      "page_impressions_unique,page_impressions,page_impressions_fan," +
                      "page_engaged_users,page_post_engagements," +
                      "page_views_total," +
                      "page_video_views,page_video_view_time";
        var url = $"{Graph}/{pageId}/insights" +
                  $"?metric={Uri.EscapeDataString(metrics)}" +
                  $"&period=day&since={since}&until={until}" +
                  $"&access_token={Uri.EscapeDataString(pageToken)}";
        var response = await client.GetAsync(url);
        var body = await response.Content.ReadAsStringAsync();
        if (!response.IsSuccessStatusCode)
            throw new InvalidOperationException(ExtractFacebookErrorMessage(body));

        using var doc = JsonDocument.Parse(body);
        if (!doc.RootElement.TryGetProperty("data", out var data))
            return [];

        // Pivot: map date â†’ { metricName: value }
        var byDate = new Dictionary<string, Dictionary<string, object>>();
        foreach (var metric in data.EnumerateArray())
        {
            if (!metric.TryGetProperty("name", out var nameProp)) continue;
            var name = nameProp.GetString() ?? "";
            if (!metric.TryGetProperty("values", out var values)) continue;
            foreach (var v in values.EnumerateArray())
            {
                if (!v.TryGetProperty("end_time", out var et)) continue;
                var date = et.GetString()![..10];
                if (!byDate.TryGetValue(date, out var row))
                { row = new Dictionary<string, object> { ["date"] = date }; byDate[date] = row; }
                row[name] = v.TryGetProperty("value", out var val)
                    ? (val.ValueKind == JsonValueKind.Number ? (object)val.GetInt64() : 0)
                    : 0;
            }
        }
        return [.. byDate.Values.OrderBy(r => r["date"].ToString())];
    }

    // Returns accurate totals for the full date range using period=total_over_range.
    // Unique-count metrics (page_impressions_unique) are NOT additive across days,
    // so summing daily rows overcounts. This call returns the true deduplicated total.
    public async Task<Dictionary<string, long>> GetPageInsightsSummaryAsync(
        string pageId, string pageToken, string since, string until)
    {
        var client = _http.CreateClient();
        var metrics = "page_impressions,page_impressions_unique,page_impressions_fan," +
                      "page_post_engagements,page_engaged_users," +
                      "page_views_total,page_fan_adds,page_fan_removes," +
                      "page_video_views";
        var url = $"{Graph}/{pageId}/insights" +
                  $"?metric={Uri.EscapeDataString(metrics)}" +
                  $"&period=total_over_range&since={since}&until={until}" +
                  $"&access_token={Uri.EscapeDataString(pageToken)}";
        var result = new Dictionary<string, long>();
        try
        {
            var response = await client.GetAsync(url);
            var body = await response.Content.ReadAsStringAsync();
            if (!response.IsSuccessStatusCode) return result;
            using var doc = JsonDocument.Parse(body);
            if (!doc.RootElement.TryGetProperty("data", out var data)) return result;
            foreach (var item in data.EnumerateArray())
            {
                if (!item.TryGetProperty("name", out var n)) continue;
                var name = n.GetString() ?? "";
                if (!item.TryGetProperty("values", out var vals)) continue;
                var first = vals.EnumerateArray().FirstOrDefault();
                if (first.ValueKind == JsonValueKind.Undefined || !first.TryGetProperty("value", out var val)) continue;
                if (val.TryGetInt64(out var num)) result[name] = num;
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Page insights total_over_range failed for {PageId}", pageId);
        }
        return result;
    }

    public async Task<List<Dictionary<string, object>>> GetPageInsightsSafeAsync(
        string pageId, string pageToken, string since, string until)
    {
        var metrics = new[]
        {
            "page_fans",
            "page_fan_adds",
            "page_fan_removes",
            "page_impressions_unique",
            "page_impressions",
            "page_impressions_fan",
            "page_engaged_users",
            "page_post_engagements",
            "page_views_total",
            "page_video_views",
            "page_video_view_time"
        };

        var client = _http.CreateClient();
        var byDate = new Dictionary<string, Dictionary<string, object>>();
        foreach (var metricName in metrics)
        {
            var url = $"{Graph}/{pageId}/insights" +
                      $"?metric={Uri.EscapeDataString(metricName)}" +
                      $"&period=day&since={since}&until={until}" +
                      $"&access_token={Uri.EscapeDataString(pageToken)}";
            try
            {
                var response = await client.GetAsync(url);
                var body = await response.Content.ReadAsStringAsync();
                if (!response.IsSuccessStatusCode)
                {
                    _logger.LogWarning("Facebook page insight metric {Metric} unavailable for {PageId}: {Message}",
                        metricName, pageId, ExtractFacebookErrorMessage(body));
                    continue;
                }

                using var doc = JsonDocument.Parse(body);
                if (!doc.RootElement.TryGetProperty("data", out var data)) continue;
                foreach (var metric in data.EnumerateArray())
                {
                    if (!metric.TryGetProperty("name", out var nameProp)) continue;
                    var name = nameProp.GetString() ?? metricName;
                    if (!metric.TryGetProperty("values", out var values)) continue;
                    foreach (var v in values.EnumerateArray())
                    {
                        if (!v.TryGetProperty("end_time", out var et)) continue;
                        var endTime = et.GetString();
                        if (string.IsNullOrWhiteSpace(endTime) || endTime.Length < 10) continue;
                        var date = endTime[..10];
                        if (!byDate.TryGetValue(date, out var row))
                        {
                            row = new Dictionary<string, object> { ["date"] = date };
                            byDate[date] = row;
                        }
                        row[name] = v.TryGetProperty("value", out var val) && val.ValueKind == JsonValueKind.Number
                            ? val.GetInt64()
                            : 0;
                    }
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Facebook page insight metric {Metric} failed for {PageId}", metricName, pageId);
            }
        }

        return [.. byDate.Values.OrderBy(r => r["date"].ToString())];
    }

    public async Task<Dictionary<string, long>> GetPageInsightsSummarySafeAsync(
        string pageId, string pageToken, string since, string until)
    {
        var metrics = new[]
        {
            "page_impressions",
            "page_impressions_unique",
            "page_impressions_fan",
            "page_post_engagements",
            "page_engaged_users",
            "page_views_total",
            "page_fan_adds",
            "page_fan_removes",
            "page_video_views"
        };

        var client = _http.CreateClient();
        var result = new Dictionary<string, long>();
        foreach (var metricName in metrics)
        {
            var url = $"{Graph}/{pageId}/insights" +
                      $"?metric={Uri.EscapeDataString(metricName)}" +
                      $"&period=total_over_range&since={since}&until={until}" +
                      $"&access_token={Uri.EscapeDataString(pageToken)}";
            try
            {
                var response = await client.GetAsync(url);
                var body = await response.Content.ReadAsStringAsync();
                if (!response.IsSuccessStatusCode)
                {
                    _logger.LogWarning("Facebook page insight summary metric {Metric} unavailable for {PageId}: {Message}",
                        metricName, pageId, ExtractFacebookErrorMessage(body));
                    continue;
                }

                using var doc = JsonDocument.Parse(body);
                if (!doc.RootElement.TryGetProperty("data", out var data)) continue;
                foreach (var item in data.EnumerateArray())
                {
                    if (!item.TryGetProperty("name", out var n)) continue;
                    var name = n.GetString() ?? metricName;
                    if (!item.TryGetProperty("values", out var vals)) continue;
                    var first = vals.EnumerateArray().FirstOrDefault();
                    if (first.ValueKind == JsonValueKind.Undefined || !first.TryGetProperty("value", out var val)) continue;
                    if (val.TryGetInt64(out var num)) result[name] = num;
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Facebook page insight summary metric {Metric} failed for {PageId}", metricName, pageId);
            }
        }

        return result;
    }

    // Fetches messaging metrics (not available on all pages; returns 0 on failure).
    public async Task<long> GetPageNewConversationsAsync(string pageId, string pageToken, string since, string until)
    {
        var client = _http.CreateClient();
        var url = $"{Graph}/{pageId}/insights" +
                  $"?metric=page_messages_new_conversations_unique" +
                  $"&period=day&since={since}&until={until}" +
                  $"&access_token={Uri.EscapeDataString(pageToken)}";
        try
        {
            var response = await client.GetAsync(url);
            var body = await response.Content.ReadAsStringAsync();
            if (!response.IsSuccessStatusCode) return 0;
            using var doc = JsonDocument.Parse(body);
            if (!doc.RootElement.TryGetProperty("data", out var data)) return 0;
            long total = 0;
            foreach (var item in data.EnumerateArray())
            {
                if (!item.TryGetProperty("values", out var vals)) continue;
                foreach (var v in vals.EnumerateArray())
                    if (v.TryGetProperty("value", out var val) && val.ValueKind == JsonValueKind.Number)
                        total += val.GetInt64();
            }
            return total;
        }
        catch { return 0; }
    }

    // â"€â"€ FB Messenger: mark conversation as read â"€â"€

    public async Task<bool> MarkConversationReadAsync(string pageId, string pageToken, string conversationId, string? recipientId = null)
    {
        var client = _http.CreateClient();
        if (!string.IsNullOrWhiteSpace(recipientId))
        {
            var markSeenResponse = await client.PostAsJsonAsync(
                $"{Graph}/{Uri.EscapeDataString(pageId)}/messages?access_token={Uri.EscapeDataString(pageToken)}",
                new
                {
                    recipient = new { id = recipientId },
                    sender_action = "mark_seen"
                });
            if (markSeenResponse.IsSuccessStatusCode) return true;
        }

        var response = await client.PostAsync(
            $"{Graph}/{Uri.EscapeDataString(conversationId)}",
            new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["access_token"] = pageToken,
                ["folder"] = "inbox"
            }));
        return response.IsSuccessStatusCode;
    }

    public async Task<bool> MarkInstagramConversationReadAsync(string pageId, string pageToken, string recipientId)
    {
        var client = _http.CreateClient();
        var response = await client.PostAsJsonAsync(
            $"{Graph}/{Uri.EscapeDataString(pageId)}/messages?platform=instagram&access_token={Uri.EscapeDataString(pageToken)}",
            new
            {
                recipient = new { id = recipientId },
                sender_action = "mark_seen"
            });
        if (response.IsSuccessStatusCode) return true;

        var body = await response.Content.ReadAsStringAsync();
        _logger.LogWarning("Instagram mark_seen failed for page {PageId}: {Status} - {Body}",
            pageId, response.StatusCode, body);
        return false;
    }

    public async Task<MetaMutationResult> ArchiveConversationAsync(string pageToken, string conversationId)
    {
        var client = _http.CreateClient();
        string? lastBody = null;
        int? lastStatus = null;
        foreach (var folder in new[] { "done", "archive" })
        {
            var response = await client.PostAsync(
                $"{Graph}/{Uri.EscapeDataString(conversationId)}",
                new FormUrlEncodedContent(new Dictionary<string, string>
                {
                    ["access_token"] = pageToken,
                    ["folder"] = folder
                }));
            if (response.IsSuccessStatusCode) return new MetaMutationResult(true);

            lastBody = await response.Content.ReadAsStringAsync();
            lastStatus = (int)response.StatusCode;
        }

        var error = ExtractFacebookErrorMessage(lastBody ?? "");
        var unsupported = (lastBody ?? "").Contains("Application does not have the capability", StringComparison.OrdinalIgnoreCase)
            || error.Contains("Application does not have the capability", StringComparison.OrdinalIgnoreCase);
        return new MetaMutationResult(false, error, lastBody, lastStatus, unsupported);
    }

    // â"€â"€ Instagram Media Insights â"€â"€

    public async Task<Dictionary<string, long>> GetInstagramMediaInsightsAsync(string mediaId, string pageToken)
    {
        var client = _http.CreateClient();
        var metrics = "impressions,reach,saved,video_views,total_interactions,shares,follows,profile_visits";
        var url = $"{Graph}/{mediaId}/insights" +
                  $"?metric={Uri.EscapeDataString(metrics)}" +
                  $"&access_token={Uri.EscapeDataString(pageToken)}";
        var result = new Dictionary<string, long>();
        var response = await client.GetAsync(url);
        if (!response.IsSuccessStatusCode) return result;
        var body = await response.Content.ReadAsStringAsync();
        try
        {
            using var doc = JsonDocument.Parse(body);
            if (!doc.RootElement.TryGetProperty("data", out var data)) return result;
            foreach (var m in data.EnumerateArray())
            {
                if (!m.TryGetProperty("name", out var n) || !m.TryGetProperty("values", out var vals)) continue;
                var first = vals.EnumerateArray().FirstOrDefault();
                if (first.ValueKind != JsonValueKind.Undefined && first.TryGetProperty("value", out var v)
                    && v.ValueKind == JsonValueKind.Number)
                    result[n.GetString() ?? ""] = v.GetInt64();
            }
        }
        catch (Exception ex) when (_logger.IsEnabled(LogLevel.Debug))
        {
            _logger.LogDebug(ex, "Could not parse IG media insights for {MediaId}", mediaId);
        }
        return result;
    }

    // â"€â"€ Instagram â"€â"€

    public async Task<List<InstagramMedia>> GetInstagramMediaAsync(string igAccountId, string pageToken, int limit = 20)
    {
        var client = _http.CreateClient();
        var url = $"{Graph}/{igAccountId}/media" +
                  $"?access_token={pageToken}" +
                  $"&fields=id,media_type,media_url,thumbnail_url,caption,like_count,comments_count,permalink,timestamp" +
                  $"&limit={limit}";
        var response = await client.GetAsync(url);
        if (!response.IsSuccessStatusCode)
        {
            var body = await response.Content.ReadAsStringAsync();
            var msg = ExtractFacebookErrorMessage(body);
            _logger.LogError("Instagram media API error for {AccountId}: {Status} â€” {Message}", igAccountId, response.StatusCode, msg);
            throw new InvalidOperationException(msg);
        }
        var res = await response.Content.ReadAsStringAsync();
        var doc = JsonDocument.Parse(res);
        var list = new List<InstagramMedia>();
        if (!doc.RootElement.TryGetProperty("data", out var data)) return list;
        foreach (var m in data.EnumerateArray())
        {
            list.Add(new InstagramMedia(
                m.GetProperty("id").GetString() ?? "",
                m.TryGetProperty("media_type", out var mt) ? mt.GetString() ?? "IMAGE" : "IMAGE",
                m.TryGetProperty("media_url", out var mu) ? mu.GetString() : null,
                m.TryGetProperty("thumbnail_url", out var tu) ? tu.GetString() : null,
                m.TryGetProperty("caption", out var cap) ? cap.GetString() : null,
                m.TryGetProperty("like_count", out var lc) ? lc.GetInt64() : 0,
                m.TryGetProperty("comments_count", out var cc) ? cc.GetInt64() : 0,
                m.TryGetProperty("permalink", out var pl) ? pl.GetString() : null,
                m.TryGetProperty("timestamp", out var ts) ? DateTime.Parse(ts.GetString() ?? "") : DateTime.UtcNow
            ));
        }
        return list;
    }

    public async Task<List<InstagramComment>> GetInstagramMediaCommentsAsync(string mediaId, string pageToken)
    {
        var client = _http.CreateClient();
        var fields = "id,text,username,timestamp,like_count";
        var url = $"{Graph}/{mediaId}/comments" +
                  $"?access_token={Uri.EscapeDataString(pageToken)}" +
                  $"&fields={Uri.EscapeDataString(fields)}" +
                  $"&limit=100";
        return await FetchInstagramCommentsWithRepliesAsync(client, url, mediaId, pageToken);
    }

    private async Task<List<InstagramComment>> FetchInstagramCommentsWithRepliesAsync(
        HttpClient client, string url, string mediaId, string pageToken)
    {
        var comments = await FetchInstagramCommentsPageAsync(client, url, mediaId);
        var replyTasks = comments.Select(async (c, i) =>
        {
            try
            {
                var replies = await GetInstagramCommentRepliesAsync(client, c.Id, pageToken);
                return (i, replies);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Could not fetch Instagram replies for comment {CommentId}", c.Id);
                return (i, new List<InstagramComment>());
            }
        });

        var allReplies = await Task.WhenAll(replyTasks);
        foreach (var (i, replies) in allReplies)
            comments[i] = comments[i] with { Replies = replies.Count > 0 ? replies : null };

        return comments;
    }

    private async Task<List<InstagramComment>> GetInstagramCommentRepliesAsync(HttpClient client, string commentId, string pageToken)
    {
        var fields = "id,text,username,timestamp,like_count";
        var url = $"{Graph}/{commentId}/replies" +
                  $"?access_token={Uri.EscapeDataString(pageToken)}" +
                  $"&fields={Uri.EscapeDataString(fields)}" +
                  $"&limit=100";
        return await FetchInstagramCommentsPageAsync(client, url, commentId);
    }

    private async Task<List<InstagramComment>> FetchInstagramCommentsPageAsync(HttpClient client, string initialUrl, string ownerId)
    {
        var comments = new List<InstagramComment>();
        var nextUrl = initialUrl;

        while (!string.IsNullOrWhiteSpace(nextUrl))
        {
            var response = await client.GetAsync(nextUrl);
            var body = await response.Content.ReadAsStringAsync();
            if (!response.IsSuccessStatusCode)
            {
                var msg = ExtractFacebookErrorMessage(body);
                _logger.LogError("Instagram comments API error for {OwnerId}: {Status} - {Message}", ownerId, response.StatusCode, msg);
                throw new InvalidOperationException(msg);
            }

            using var doc = JsonDocument.Parse(body);
            if (doc.RootElement.TryGetProperty("data", out var data))
            {
                foreach (var c in data.EnumerateArray())
                    comments.Add(ParseInstagramComment(c));
            }

            nextUrl = null;
            if (doc.RootElement.TryGetProperty("paging", out var paging) &&
                paging.TryGetProperty("next", out var next) &&
                next.ValueKind == JsonValueKind.String)
            {
                nextUrl = next.GetString();
            }
        }

        return comments
            .GroupBy(c => c.Id)
            .Select(g => g.First())
            .ToList();
    }

    private static InstagramComment ParseInstagramComment(JsonElement c)
    {
        var replies = new List<InstagramComment>();
        if (c.TryGetProperty("replies", out var rep) && rep.TryGetProperty("data", out var repData))
            foreach (var r in repData.EnumerateArray())
                replies.Add(ParseInstagramComment(r));
        var likeCount = c.TryGetProperty("like_count", out var lk) ? lk.GetInt64() : 0;
        return new InstagramComment(
            c.GetProperty("id").GetString() ?? "",
            c.TryGetProperty("text", out var t) ? t.GetString() : null,
            c.TryGetProperty("username", out var u) ? u.GetString() : null,
            c.TryGetProperty("timestamp", out var ts) ? DateTime.Parse(ts.GetString() ?? "") : DateTime.UtcNow,
            replies.Count > 0 ? replies : null,
            likeCount,
            c.TryGetProperty("profile_picture_url", out var pp) ? pp.GetString() : null
        );
    }

    public async Task<bool> ReplyToInstagramCommentAsync(string commentId, string message, string pageToken)
    {
        var client = _http.CreateClient();
        var url = $"{Graph}/{commentId}/replies";
        var payload = new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["message"] = message,
            ["access_token"] = pageToken
        });
        try
        {
            var res = await client.PostAsync(url, payload);
            return res.IsSuccessStatusCode;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to reply to Instagram comment {CommentId}", commentId);
            return false;
        }
    }

    public async Task<bool> HideInstagramCommentAsync(string commentId, bool hide, string pageToken)
    {
        var client = _http.CreateClient();
        var payload = new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["hide"] = hide ? "true" : "false",
            ["access_token"] = pageToken
        });
        try
        {
            var res = await client.PostAsync($"{Graph}/{commentId}", payload);
            return res.IsSuccessStatusCode;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to hide Instagram comment {CommentId}", commentId);
            return false;
        }
    }

    public async Task<bool> DeleteInstagramCommentAsync(string commentId, string pageToken)
    {
        var client = _http.CreateClient();
        try
        {
            var res = await client.DeleteAsync($"{Graph}/{commentId}?access_token={Uri.EscapeDataString(pageToken)}");
            return res.IsSuccessStatusCode;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to delete Instagram comment {CommentId}", commentId);
            return false;
        }
    }

    public async Task<bool> DeleteInstagramMediaAsync(string mediaId, string pageToken)
    {
        var client = _http.CreateClient();
        try
        {
            var res = await client.DeleteAsync($"{Graph}/{mediaId}?access_token={Uri.EscapeDataString(pageToken)}");
            return res.IsSuccessStatusCode;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to delete Instagram media {MediaId}", mediaId);
            return false;
        }
    }

    public async Task<Dictionary<string, bool>> VerifyInstagramMediaExistAsync(IEnumerable<string> mediaIds, string pageToken)
    {
        var client = _http.CreateClient();
        var result = new Dictionary<string, bool>();
        var ids = mediaIds.Where(id => !string.IsNullOrWhiteSpace(id)).Distinct().ToList();
        if (ids.Count == 0) return result;

        var checks = ids.Select(async id =>
        {
            try
            {
                var res = await client.GetAsync($"{Graph}/{id}?fields=id&access_token={Uri.EscapeDataString(pageToken)}");
                return (id, res.IsSuccessStatusCode);
            }
            catch
            {
                return (id, false);
            }
        });

        foreach (var (id, exists) in await Task.WhenAll(checks))
            result[id] = exists;

        return result;
    }

    // â"€â"€ Published Posts with Insights â"€â"€

    public record PublishedPostsPage(List<FacebookPost> Posts, string? NextCursor);

    public async Task<PublishedPostsPage> GetPublishedPostsWithInsightsAsync(
        string pageId, string pageToken, int limit = 50, string? since = null, string? after = null, long? insightsSinceUnix = null)
    {
        var client = _http.CreateClient();
        return await GetPostsEdgeWithInsightsAsync(client, pageId, pageToken, "published_posts", limit, since, after, insightsSinceUnix);
    }

    public async Task<PublishedPostsPage> GetFeedPostsWithInsightsAsync(
        string pageId, string pageToken, int limit = 50, string? since = null, string? after = null, long? insightsSinceUnix = null)
    {
        var client = _http.CreateClient();
        return await GetPostsEdgeWithInsightsAsync(client, pageId, pageToken, "feed", limit, since, after, insightsSinceUnix);
    }

    private async Task<PublishedPostsPage> GetPostsEdgeWithInsightsAsync(
        HttpClient client, string pageId, string pageToken, string edge, int limit = 50, string? since = null, string? after = null, long? insightsSinceUnix = null)
    {
        var fields = "id,message,story,permalink_url,created_time" +
                     ",likes.limit(0).summary(true)" +
                     ",comments.limit(0).summary(true)" +
                     ",reactions.limit(0).summary(true)" +
                     ",shares";
        var url = $"{Graph}/{pageId}/{edge}" +
                  $"?access_token={pageToken}" +
                  $"&fields={Uri.EscapeDataString(fields)}" +
                  $"&limit={limit}";
        if (!string.IsNullOrEmpty(since)) url += $"&since={since}";
        if (!string.IsNullOrEmpty(after)) url += $"&after={Uri.EscapeDataString(after)}";

        var response = await client.GetAsync(url);
        if (!response.IsSuccessStatusCode)
        {
            var body = await response.Content.ReadAsStringAsync();
            var msg = ExtractFacebookErrorMessage(body);
            _logger.LogError("Facebook published_posts API error for page {PageId}: {Status} â€” {Message}", pageId, response.StatusCode, msg);
            throw new InvalidOperationException(msg);
        }

        var res = await response.Content.ReadAsStringAsync();
        var doc = JsonDocument.Parse(res);
        var posts = new List<FacebookPost>();
        if (!doc.RootElement.TryGetProperty("data", out var data)) return new PublishedPostsPage(posts, null);
        foreach (var p in data.EnumerateArray())
        {
            var postId = p.GetProperty("id").GetString() ?? "";
            var insights = string.IsNullOrWhiteSpace(postId)
                ? new FacebookPostInsights()
                : await GetPostInsightsAsync(client, postId, pageToken, insightsSinceUnix);
            var likeCount = p.TryGetProperty("likes", out var l) && l.TryGetProperty("summary", out var ls) && ls.TryGetProperty("total_count", out var lc) ? lc.GetInt64() : 0;
            var commentCount = p.TryGetProperty("comments", out var c) && c.TryGetProperty("summary", out var cs) && cs.TryGetProperty("total_count", out var cc) ? cc.GetInt64() : 0;
            var reactionCount = likeCount;
            var hasReactionSummary = false;
            if (p.TryGetProperty("reactions", out var rx)
                && rx.TryGetProperty("summary", out var rs)
                && rs.TryGetProperty("total_count", out var rc))
            {
                reactionCount = rc.GetInt64();
                hasReactionSummary = true;
            }
            var shareCount = p.TryGetProperty("shares", out var sh) && sh.TryGetProperty("count", out var shc) ? shc.GetInt64() : 0;
            var totalReactions = hasReactionSummary ? reactionCount : likeCount;
            var totalViews = Math.Max(insights.Views, Math.Max(insights.VideoViews, insights.Reach));

            posts.Add(new FacebookPost(
                postId,
                p.TryGetProperty("message", out var m) ? m.GetString() :
                    p.TryGetProperty("description", out var d) ? d.GetString() : null,
                p.TryGetProperty("story", out var s) ? s.GetString() : null,
                null,
                likeCount,
                commentCount,
                p.TryGetProperty("permalink_url", out var pl) ? pl.GetString() : null,
                p.TryGetProperty("created_time", out var ct) ? DateTime.Parse(ct.GetString() ?? "") : DateTime.UtcNow,
                shareCount,
                insights.Reach,
                totalViews,
                insights.VideoViews,
                insights.Viewers,
                insights.Follows,
                insights.Engagements > 0 ? insights.Engagements : totalReactions + commentCount + shareCount,
                totalReactions,
                insights.Saves,
                insights.LinkClicks,
                insights.WatchTime,
                insights.AverageVideoWatchTime,
                insights.ThreeSecondVideoViews,
                insights.EstimatedEarnings,
                insights.HasInsightsData
            ));
        }

        string? nextCursor = null;
        if (doc.RootElement.TryGetProperty("paging", out var paging)
            && paging.TryGetProperty("cursors", out var cursors)
            && cursors.TryGetProperty("after", out var afterCursor))
        {
            // Only provide a next cursor if Facebook also provides a "next" link
            if (paging.TryGetProperty("next", out _))
                nextCursor = afterCursor.GetString();
        }

        return new PublishedPostsPage(posts, nextCursor);
    }

    public async Task<FacebookPost> GetPostDetailWithInsightsAsync(string postId, string pageToken, long? insightsSinceUnix = null)
    {
        var client = _http.CreateClient();
        var fields = "id,message,story,permalink_url,created_time" +
                     ",likes.limit(0).summary(true)" +
                     ",comments.limit(0).summary(true)" +
                     ",reactions.limit(0).summary(true)" +
                     ",shares";
        var url = $"{Graph}/{Uri.EscapeDataString(postId)}" +
                  $"?access_token={Uri.EscapeDataString(pageToken)}" +
                  $"&fields={Uri.EscapeDataString(fields)}";

        var response = await client.GetAsync(url);
        var body = await response.Content.ReadAsStringAsync();
        if (!response.IsSuccessStatusCode)
        {
            var msg = ExtractFacebookErrorMessage(body);
            _logger.LogError("Facebook post detail API error for post {PostId}: {Status} - {Message}", postId, response.StatusCode, msg);
            throw new InvalidOperationException(msg);
        }

        using var doc = JsonDocument.Parse(body);
        var p = doc.RootElement;
        var insights = await GetPostInsightsAsync(client, postId, pageToken, insightsSinceUnix);
        var likeCount = p.TryGetProperty("likes", out var l) && l.TryGetProperty("summary", out var ls) && ls.TryGetProperty("total_count", out var lc) ? lc.GetInt64() : 0;
        var commentCount = p.TryGetProperty("comments", out var c) && c.TryGetProperty("summary", out var cs) && cs.TryGetProperty("total_count", out var cc) ? cc.GetInt64() : 0;
        var reactionCount = likeCount;
        var hasReactionSummary = false;
        if (p.TryGetProperty("reactions", out var rx)
            && rx.TryGetProperty("summary", out var rs)
            && rs.TryGetProperty("total_count", out var rc))
        {
            reactionCount = rc.GetInt64();
            hasReactionSummary = true;
        }
        var shareCount = p.TryGetProperty("shares", out var sh) && sh.TryGetProperty("count", out var shc) ? shc.GetInt64() : 0;
        var totalReactions = hasReactionSummary ? reactionCount : likeCount;
        var totalViews = Math.Max(insights.Views, Math.Max(insights.VideoViews, insights.Reach));

        return new FacebookPost(
            p.TryGetProperty("id", out var id) ? id.GetString() ?? postId : postId,
            p.TryGetProperty("message", out var m) ? m.GetString() :
                p.TryGetProperty("description", out var d) ? d.GetString() : null,
            p.TryGetProperty("story", out var s) ? s.GetString() : null,
            null,
            likeCount,
            commentCount,
            p.TryGetProperty("permalink_url", out var pl) ? pl.GetString() : null,
            p.TryGetProperty("created_time", out var ct) ? DateTime.Parse(ct.GetString() ?? "") : DateTime.UtcNow,
            shareCount,
            insights.Reach,
            totalViews,
            insights.VideoViews,
            insights.Viewers,
            insights.Follows,
            insights.Engagements > 0 ? insights.Engagements : totalReactions + commentCount + shareCount,
            totalReactions,
            insights.Saves,
            insights.LinkClicks,
            insights.WatchTime,
            insights.AverageVideoWatchTime,
            insights.ThreeSecondVideoViews,
            insights.EstimatedEarnings,
            insights.HasInsightsData
        );
    }

    public async Task<string?> GetPostAttachmentImageAsync(string postId, string pageToken)
    {
        var client = _http.CreateClient();
        var fields = "media,type,url,subattachments{media,type,url}";
        var url = $"{Graph}/{Uri.EscapeDataString(postId)}/attachments" +
                  $"?access_token={Uri.EscapeDataString(pageToken)}" +
                  $"&fields={Uri.EscapeDataString(fields)}" +
                  $"&limit=10";
        try
        {
            var response = await client.GetAsync(url);
            if (!response.IsSuccessStatusCode) return null;
            using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
            if (!doc.RootElement.TryGetProperty("data", out var data) || data.ValueKind != JsonValueKind.Array)
                return null;

            foreach (var attachment in data.EnumerateArray())
            {
                var mediaUrl = ExtractAttachmentMediaUrl(attachment);
                if (!string.IsNullOrWhiteSpace(mediaUrl)) return mediaUrl;

                if (!attachment.TryGetProperty("subattachments", out var subattachments) ||
                    !subattachments.TryGetProperty("data", out var subData) ||
                    subData.ValueKind != JsonValueKind.Array)
                    continue;

                foreach (var subattachment in subData.EnumerateArray())
                {
                    mediaUrl = ExtractAttachmentMediaUrl(subattachment);
                    if (!string.IsNullOrWhiteSpace(mediaUrl)) return mediaUrl;
                }
            }
        }
        catch (Exception ex)
        {
            _logger.LogDebug(ex, "Could not fetch post attachment image for {PostId}", postId);
        }

        return null;
    }

    public async Task<string?> LikePostAsync(string pageToken, string postId)
    {
        var client = _http.CreateClient();
        var response = await client.PostAsync(
            $"{Graph}/{Uri.EscapeDataString(postId)}/likes",
            new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["access_token"] = pageToken
            }));
        var body = await response.Content.ReadAsStringAsync();
        if (!response.IsSuccessStatusCode)
        {
            _logger.LogWarning("Facebook like post API error for {PostId}: {Status} {Body}", postId, response.StatusCode, body);
            throw new InvalidOperationException(ExtractFacebookErrorMessage(body));
        }

        return postId;
    }

    private static string? ExtractPostMediaUrl(JsonElement post)
    {
        // Keep legacy fallbacks for cached/older responses, but do not request these fields from Graph.
        if (post.TryGetProperty("full_picture", out var fullPicture) && fullPicture.ValueKind == JsonValueKind.String)
            return fullPicture.GetString();
        if (post.TryGetProperty("picture", out var picture) && picture.ValueKind == JsonValueKind.String)
            return picture.GetString();

        if (!post.TryGetProperty("attachments", out var attachments) ||
            !attachments.TryGetProperty("data", out var data) ||
            data.ValueKind != JsonValueKind.Array)
            return null;

        foreach (var attachment in data.EnumerateArray())
        {
            var mediaUrl = ExtractAttachmentMediaUrl(attachment);
            if (!string.IsNullOrWhiteSpace(mediaUrl))
                return mediaUrl;

            if (!attachment.TryGetProperty("subattachments", out var subattachments) ||
                !subattachments.TryGetProperty("data", out var subData) ||
                subData.ValueKind != JsonValueKind.Array)
                continue;

            foreach (var subattachment in subData.EnumerateArray())
            {
                mediaUrl = ExtractAttachmentMediaUrl(subattachment);
                if (!string.IsNullOrWhiteSpace(mediaUrl))
                    return mediaUrl;
            }
        }

        return null;
    }

    private static string? ExtractAttachmentMediaUrl(JsonElement attachment)
    {
        if (attachment.TryGetProperty("media", out var media))
        {
            if (media.TryGetProperty("image", out var image) &&
                image.TryGetProperty("src", out var imageSrc) &&
                imageSrc.ValueKind == JsonValueKind.String)
                return imageSrc.GetString();

            if (media.TryGetProperty("source", out var source) &&
                source.ValueKind == JsonValueKind.String)
                return source.GetString();
        }

        if (attachment.TryGetProperty("url", out var url) && url.ValueKind == JsonValueKind.String)
            return url.GetString();

        return null;
    }

    public async Task<string?> CommentOnPostAsync(string pageToken, string postId, string message)
    {
        var client = _http.CreateClient();
        var response = await client.PostAsync(
            $"{Graph}/{Uri.EscapeDataString(postId)}/comments",
            new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["message"] = message,
                ["access_token"] = pageToken
            }));
        var body = await response.Content.ReadAsStringAsync();
        if (!response.IsSuccessStatusCode)
        {
            _logger.LogWarning("Facebook comment post API error for {PostId}: {Status} {Body}", postId, response.StatusCode, body);
            throw new InvalidOperationException(ExtractFacebookErrorMessage(body));
        }

        using var doc = JsonDocument.Parse(body);
        return doc.RootElement.TryGetProperty("id", out var id) ? id.GetString() : null;
    }

    public async Task<PublishedPostsPage> GetAllPublishedPostsWithInsightsAsync(
        string pageId, string pageToken, string? since = null, int pageSize = 100, long? insightsSinceUnix = null)
    {
        var allPosts = new List<FacebookPost>();
        string? after = null;
        var safePageSize = Math.Clamp(pageSize, 1, 100);

        do
        {
            var page = await GetPublishedPostsWithInsightsAsync(pageId, pageToken, safePageSize, since, after, insightsSinceUnix);
            allPosts.AddRange(page.Posts);
            after = page.NextCursor;
        }
        while (!string.IsNullOrWhiteSpace(after));

        return new PublishedPostsPage(
            [.. allPosts
                .GroupBy(p => p.Id)
                .Select(g => g.First())
                .OrderByDescending(p => p.CreatedTime)],
            null);
    }

    // â"€â"€ Instagram DM (Messenger API for Instagram) â"€â"€

    private sealed record FacebookPostInsights(
        long Reach = 0,
        long Views = 0,
        long VideoViews = 0,
        long Viewers = 0,
        long Follows = 0,
        long Engagements = 0,
        long Reactions = 0,
        long Saves = 0,
        long LinkClicks = 0,
        long WatchTime = 0,
        long AverageVideoWatchTime = 0,
        long ThreeSecondVideoViews = 0,
        decimal EstimatedEarnings = 0,
        bool HasInsightsData = false);

    // Core metrics available for all post types (photo, link, status).
    private static readonly string[] CorePostInsightMetrics =
    [
        "post_impressions_unique",
        "post_impressions",
        "post_engaged_users",
        "post_clicks",
        "post_clicks_by_type",
        "post_reactions_by_type_total",
        "post_video_views",
        "post_video_views_unique",
        "post_video_view_time",
        "post_video_avg_time_watched",
    ];

    // Video-specific / restricted metrics â€” tried individually in the fallback only.
    private static readonly string[] ExtendedPostInsightMetrics =
    [
        "post_video_views_3s",
        "post_saves",
        "post_follows",
        "post_video_ad_break_earnings"
    ];

    private static readonly string[] AllPostInsightMetrics =
        [.. CorePostInsightMetrics, .. ExtendedPostInsightMetrics];

    private static readonly string CorePostInsightMetricsCsv =
        string.Join(",", CorePostInsightMetrics);

    // Extracts a metric value from a "values" array.
    // When sumDaily=false (lifetime): returns the first entry's value.
    // When sumDaily=true (period=day): sums all daily entries â€” numbers are added, objects are merged by key.
    private static JsonElement? ExtractMetricValue(JsonElement metricValues, bool sumDaily)
    {
        if (!sumDaily)
        {
            var first = metricValues.EnumerateArray().FirstOrDefault();
            if (first.ValueKind == JsonValueKind.Undefined || !first.TryGetProperty("value", out var v)) return null;
            return v.Clone();
        }

        long numericSum = 0;
        Dictionary<string, long>? objSum = null;
        var hasData = false;
        foreach (var entry in metricValues.EnumerateArray())
        {
            if (!entry.TryGetProperty("value", out var val)) continue;
            hasData = true;
            if (val.ValueKind == JsonValueKind.Number)
                numericSum += val.TryGetInt64(out var n) ? n : (long)val.GetDouble();
            else if (val.ValueKind == JsonValueKind.Object)
            {
                objSum ??= [];
                foreach (var prop in val.EnumerateObject())
                    if (prop.Value.ValueKind == JsonValueKind.Number)
                        objSum[prop.Name] = objSum.GetValueOrDefault(prop.Name) +
                            (prop.Value.TryGetInt64(out var pn) ? pn : (long)prop.Value.GetDouble());
            }
        }
        if (!hasData) return null;

        if (objSum != null)
        {
            using var ms = new MemoryStream();
            using var writer = new Utf8JsonWriter(ms);
            writer.WriteStartObject();
            foreach (var kv in objSum) writer.WriteNumber(kv.Key, kv.Value);
            writer.WriteEndObject();
            writer.Flush();
            using var objDoc = JsonDocument.Parse(ms.ToArray());
            return objDoc.RootElement.Clone();
        }
        using var numDoc = JsonDocument.Parse(numericSum.ToString());
        return numDoc.RootElement.Clone();
    }

    private async Task<FacebookPostInsights> GetPostInsightsAsync(
        HttpClient client, string postId, string pageToken, long? insightsSinceUnix = null)
    {
        var values = new Dictionary<string, JsonElement>();
        var sumDaily = insightsSinceUnix.HasValue;
        var period = sumDaily ? "day" : "lifetime";
        var dateFilter = sumDaily ? $"&since={insightsSinceUnix}&until={DateTimeOffset.UtcNow.ToUnixTimeSeconds()}" : "";

        // Try a single batch call first for metrics available on most post types.
        var batchUrl = $"{Graph}/{postId}/insights" +
                       $"?metric={Uri.EscapeDataString(CorePostInsightMetricsCsv)}" +
                       $"&period={period}{dateFilter}&access_token={Uri.EscapeDataString(pageToken)}";
        try
        {
            using var batchDoc = JsonDocument.Parse(await client.GetStringAsync(batchUrl));
            if (batchDoc.RootElement.TryGetProperty("data", out var batchData))
            {
                foreach (var item in batchData.EnumerateArray())
                {
                    if (!item.TryGetProperty("name", out var nameProp)) continue;
                    var metricName = nameProp.GetString();
                    if (string.IsNullOrEmpty(metricName)) continue;
                    if (!item.TryGetProperty("values", out var metricValues)) continue;
                    var extracted = ExtractMetricValue(metricValues, sumDaily);
                    if (extracted.HasValue) values[metricName] = extracted.Value;
                }
            }
        }
        catch (Exception ex)
        {
            _logger.LogDebug(ex, "Batch insights failed for post {PostId}, falling back to per-metric calls", postId);
            // Fallback: fetch each metric independently so a single unavailable metric doesn't break the rest.
            foreach (var metric in AllPostInsightMetrics)
            {
                try
                {
                    var url = $"{Graph}/{postId}/insights/{metric}?period={period}{dateFilter}&access_token={Uri.EscapeDataString(pageToken)}";
                    using var doc = JsonDocument.Parse(await client.GetStringAsync(url));
                    if (!doc.RootElement.TryGetProperty("data", out var data)) continue;
                    var item = data.EnumerateArray().FirstOrDefault();
                    if (item.ValueKind == JsonValueKind.Undefined || !item.TryGetProperty("values", out var metricValues)) continue;
                    var extracted = ExtractMetricValue(metricValues, sumDaily);
                    if (extracted.HasValue) values[metric] = extracted.Value;
                }
                catch (Exception inner)
                {
                    _logger.LogDebug(inner, "Facebook post insight metric {Metric} is unavailable for post {PostId}", metric, postId);
                }
            }
        }

        foreach (var metric in ExtendedPostInsightMetrics.Where(metric => !values.ContainsKey(metric)))
        {
            try
            {
                var url = $"{Graph}/{postId}/insights/{metric}?period={period}{dateFilter}&access_token={Uri.EscapeDataString(pageToken)}";
                using var doc = JsonDocument.Parse(await client.GetStringAsync(url));
                if (!doc.RootElement.TryGetProperty("data", out var data)) continue;
                var item = data.EnumerateArray().FirstOrDefault();
                if (item.ValueKind == JsonValueKind.Undefined || !item.TryGetProperty("values", out var metricValues)) continue;
                var extracted = ExtractMetricValue(metricValues, sumDaily);
                if (extracted.HasValue) values[metric] = extracted.Value;
            }
            catch (Exception inner)
            {
                _logger.LogDebug(inner, "Facebook extended post insight metric {Metric} is unavailable for post {PostId}", metric, postId);
            }
        }

        if (values.Count == 0)
            _logger.LogWarning("All insight metrics failed for post {PostId} â€” token likely missing read_insights permission", postId);

        var clicksByType = values.TryGetValue("post_clicks_by_type", out var cbt) ? cbt : default;
        var reactionsByType = values.TryGetValue("post_reactions_by_type_total", out var rbt) ? rbt : default;
        var reach = GetMetric(values, "post_impressions_unique");
        var videoViewers = GetMetric(values, "post_video_views_unique");
        var linkClicks = GetNestedMetric(clicksByType, "link clicks", "link_clicks", "link");

        return new FacebookPostInsights(
            Reach: reach,
            Views: Math.Max(GetMetric(values, "post_impressions"), Math.Max(reach, GetMetric(values, "post_video_views"))),
            VideoViews: GetMetric(values, "post_video_views"),
            Viewers: videoViewers > 0 ? videoViewers : reach,
            Follows: GetMetric(values, "post_follows"),
            Engagements: GetMetric(values, "post_engaged_users"),
            Reactions: SumMetricValue(reactionsByType),
            Saves: GetMetric(values, "post_saves"),
            LinkClicks: linkClicks > 0 ? linkClicks : GetMetric(values, "post_clicks"),
            WatchTime: GetMetric(values, "post_video_view_time"),
            AverageVideoWatchTime: GetMetric(values, "post_video_avg_time_watched"),
            ThreeSecondVideoViews: GetMetric(values, "post_video_views_3s"),
            EstimatedEarnings: GetDecimalMetric(values, "post_video_ad_break_earnings"),
            HasInsightsData: values.Count > 0
        );
    }

    private static long GetMetric(Dictionary<string, JsonElement> values, string name)
        => values.TryGetValue(name, out var value) ? SumMetricValue(value) : 0;

    private static decimal GetDecimalMetric(Dictionary<string, JsonElement> values, string name)
        => values.TryGetValue(name, out var value) ? SumDecimalMetricValue(value) : 0;

    private static long GetNestedMetric(JsonElement value, params string[] keys)
    {
        if (value.ValueKind != JsonValueKind.Object) return 0;
        foreach (var key in keys)
        {
            if (value.TryGetProperty(key, out var nested)) return SumMetricValue(nested);
        }
        return 0;
    }

    private static long SumMetricValue(JsonElement value)
    {
        return value.ValueKind switch
        {
            JsonValueKind.Number => value.TryGetInt64(out var n) ? n : (long)value.GetDouble(),
            JsonValueKind.Object => value.EnumerateObject().Sum(p => SumMetricValue(p.Value)),
            JsonValueKind.Array => value.EnumerateArray().Sum(SumMetricValue),
            _ => 0
        };
    }

    private static decimal SumDecimalMetricValue(JsonElement value)
    {
        return value.ValueKind switch
        {
            JsonValueKind.Number => value.TryGetDecimal(out var n) ? n : (decimal)value.GetDouble(),
            JsonValueKind.Object => value.EnumerateObject().Sum(p => SumDecimalMetricValue(p.Value)),
            JsonValueKind.Array => value.EnumerateArray().Sum(SumDecimalMetricValue),
            _ => 0
        };
    }

    // â"€â"€ Messenger API for Instagram â"€â"€
    // Uses the connected Facebook Page ID (not IG User ID) as the entry point,
    // which is the correct approach per Meta's Messenger API for Instagram docs.
    public async Task<List<FacebookConversation>> GetInstagramConversationsAsync(
        string pageId, string pageToken, string igUserId)
    {
        var client = _http.CreateClient();
        var fields = "id,snippet,updated_time,unread_count,participants{id,name,username,profile_pic,picture{url}}";
        var baseUrl = $"{Graph}/{pageId}/conversations" +
                      $"?platform=instagram" +
                      $"&access_token={Uri.EscapeDataString(pageToken)}" +
                      $"&fields={Uri.EscapeDataString(fields)}" +
                      $"&limit=50";

        var response = await client.GetAsync(baseUrl);
        var body = await response.Content.ReadAsStringAsync();
        if (!response.IsSuccessStatusCode)
        {
            var msg = ExtractFacebookErrorMessage(body);
            _logger.LogWarning("Instagram DM unavailable page={PageId} ig={IgUserId} status={Status} err={Err}", pageId, igUserId, response.StatusCode, msg);
            throw new InvalidOperationException(msg);
        }

        var list = new List<FacebookConversation>();
        using var doc = JsonDocument.Parse(body);
        if (!doc.RootElement.TryGetProperty("data", out var data)) return list;

        // Bước 1: parse participants từ response — lấy profile_pic / picture nếu có
        var igRawList = new List<(string id, string? snippet, DateTime updated, string? pid, string? pname, string? ppic, int unread)>();
        foreach (var conv in data.EnumerateArray())
        {
            string? pid = null, pname = null, ppic = null;
            if (conv.TryGetProperty("participants", out var parts) && parts.TryGetProperty("data", out var pdata))
            {
                string? fallbackId = null, fallbackName = null, fallbackPic = null;
                foreach (var part in pdata.EnumerateArray())
                {
                    var partId = part.TryGetProperty("id", out var pi) ? pi.GetString() : null;
                    var partName = part.TryGetProperty("name", out var pn) ? pn.GetString()
                        : part.TryGetProperty("username", out var un) ? un.GetString() : null;
                    string? partPic = part.TryGetProperty("profile_pic", out var pp) ? pp.GetString() : null;
                    if (partPic == null && part.TryGetProperty("picture", out var pic2))
                    {
                        if (pic2.TryGetProperty("url", out var pic2url))
                            partPic = pic2url.GetString();
                        else if (pic2.TryGetProperty("data", out var pic2d) && pic2d.TryGetProperty("url", out var pic2du))
                            partPic = pic2du.GetString();
                    }
                    fallbackId ??= partId;
                    fallbackName ??= partName;
                    fallbackPic ??= partPic;
                    if (partId == igUserId || partId == pageId) continue;
                    pid = partId; pname = partName; ppic = partPic;
                }
                if (pid == null) { pid = fallbackId; pname = fallbackName; ppic = fallbackPic; }
            }
            igRawList.Add((
                conv.GetProperty("id").GetString() ?? "",
                conv.TryGetProperty("snippet", out var sn) ? sn.GetString() : null,
                conv.TryGetProperty("updated_time", out var ut) ? DateTime.Parse(ut.GetString() ?? "") : DateTime.UtcNow,
                pid, pname, ppic,
                conv.TryGetProperty("unread_count", out var uc) ? uc.GetInt32() : 0
            ));
        }

        // BÆ°á»›c 2: vá»›i IG IGSID chÆ°a cÃ³ áº£nh â†’ gá»i /{igsid}?fields=profile_picture_url song song
        // Instagram API tráº£ vá» profile_picture_url náº¿u page cÃ³ quyá»n instagram_manage_messages
        var missingIgPids = igRawList
            .Where(c => c.pid != null && (string.IsNullOrWhiteSpace(c.pname) || string.IsNullOrWhiteSpace(c.ppic)))
            .Select(c => c.pid!)
            .Distinct()
            .ToList();

        var igProfileMap = new Dictionary<string, (string? Name, string? Picture)>();
        if (missingIgPids.Count > 0)
        {
            var igProfileFetches = missingIgPids.Select(async igPid =>
                (igPid, profile: await TryResolveMessengerProfileAsync(client, pageToken, igPid)));
            foreach (var (igPid, profile) in await Task.WhenAll(igProfileFetches))
                if (profile.Name != null || profile.Picture != null) igProfileMap[igPid] = profile;
        }

        // BÆ°á»›c 3: ghÃ©p káº¿t quáº£ cuá»‘i
        foreach (var c in igRawList)
        {
            var profile = c.pid != null && igProfileMap.TryGetValue(c.pid, out var foundProfile)
                ? foundProfile
                : default;
            var finalName = string.IsNullOrWhiteSpace(c.pname) ? profile.Name : c.pname;
            var finalPic = string.IsNullOrWhiteSpace(c.ppic) ? profile.Picture : c.ppic;
            list.Add(new FacebookConversation(c.id, c.snippet, c.updated, c.pid, finalName, finalPic, c.unread));
        }
        return list;
    }

    public async Task<List<FacebookMessage>> GetInstagramConversationMessagesAsync(
        string pageToken, string conversationId, string igUserId, string? pageId = null)
    {
        var client = _http.CreateClient();
        // Note: platform=instagram is NOT used here â€” it only applies to the conversations
        // list endpoint. Passing it to /{conversation-id}/messages causes Graph API to
        // silently return an empty data array even when messages exist.
        var url = $"{Graph}/{conversationId}/messages" +
                  $"?access_token={Uri.EscapeDataString(pageToken)}" +
                  $"&fields=id,message,created_time,from,attachments{{mime_type,name}}" +
                  $"&limit=50";
        var response = await client.GetAsync(url);
        var body = await response.Content.ReadAsStringAsync();
        if (!response.IsSuccessStatusCode)
        {
            var msg = ExtractFacebookErrorMessage(body);
            _logger.LogError("Instagram DM messages error for {ConversationId}: {Status} â€” {Message}",
                conversationId, response.StatusCode, msg);
            throw new InvalidOperationException(msg);
        }
        var doc = JsonDocument.Parse(body);
        var list = new List<FacebookMessage>();
        if (!doc.RootElement.TryGetProperty("data", out var data)) return list;
        foreach (var msg in data.EnumerateArray())
        {
            var from = msg.TryGetProperty("from", out var f) ? f : default;
            var fromId = from.ValueKind != JsonValueKind.Undefined && from.TryGetProperty("id", out var fi) ? fi.GetString() : null;
            var fromName = from.ValueKind != JsonValueKind.Undefined && from.TryGetProperty("name", out var fn) ? fn.GetString() : null;
            var textContent = msg.TryGetProperty("message", out var m) ? m.GetString() : null;
            if (string.IsNullOrEmpty(textContent) && msg.TryGetProperty("attachments", out var atts)
                && atts.TryGetProperty("data", out var attData) && attData.GetArrayLength() > 0)
            {
                var mime = attData[0].TryGetProperty("mime_type", out var mt) ? mt.GetString() ?? "" : "";
                textContent = mime.StartsWith("video") ? "[Video]"
                    : mime.StartsWith("image") ? "[Image]"
                    : mime.StartsWith("audio") ? "[Audio]"
                    : "[Attachment]";
            }
            var isFromPage = fromId == igUserId || (!string.IsNullOrWhiteSpace(pageId) && fromId == pageId);
            list.Add(new FacebookMessage(
                msg.GetProperty("id").GetString() ?? "",
                textContent,
                msg.TryGetProperty("created_time", out var ct) ? DateTime.Parse(ct.GetString() ?? "") : DateTime.UtcNow,
                fromId, fromName,
                isFromPage
            ));
        }
        return [.. list.OrderBy(x => x.CreatedTime)];
    }

    public async Task<InstagramSendResult> SendInstagramMessageAsync(string pageId, string pageToken, string recipientId, string message)
    {
        var client = _http.CreateClient();
        var url = $"{Graph}/{pageId}/messages?platform=instagram&access_token={Uri.EscapeDataString(pageToken)}";
        var payload = new
        {
            recipient = new { id = recipientId },
            message = new { text = message },
            messaging_type = "RESPONSE"
        };
        var humanAgentPayload = new
        {
            recipient = new { id = recipientId },
            message = new { text = message },
            messaging_type = "MESSAGE_TAG",
            tag = "HUMAN_AGENT"
        };
        try
        {
            var res = await client.PostAsJsonAsync(url, payload);
            if (!res.IsSuccessStatusCode)
            {
                var errBody = await res.Content.ReadAsStringAsync();
                var msg = ExtractFacebookErrorMessage(errBody);
                _logger.LogWarning("Instagram send message failed for page {PageId}: {Status} â€” {Body}",
                    pageId, res.StatusCode, errBody);
                if (IsInstagramReplyWindowError(errBody))
                {
                    var humanAgentRes = await client.PostAsJsonAsync(url, humanAgentPayload);
                    if (humanAgentRes.IsSuccessStatusCode)
                    {
                        _logger.LogInformation("Instagram message sent with HUMAN_AGENT tag for page {PageId}", pageId);
                        return new InstagramSendResult(true, null, Mode: "HUMAN_AGENT", StatusCode: (int)humanAgentRes.StatusCode);
                    }

                    var humanAgentErrBody = await humanAgentRes.Content.ReadAsStringAsync();
                    var humanAgentMsg = ExtractFacebookErrorMessage(humanAgentErrBody);
                    _logger.LogWarning("Instagram HUMAN_AGENT send failed for page {PageId}: {Status} - {Body}",
                        pageId, humanAgentRes.StatusCode, humanAgentErrBody);
                    return new InstagramSendResult(false, humanAgentMsg, humanAgentErrBody, "HUMAN_AGENT", (int)humanAgentRes.StatusCode);
                }

                return new InstagramSendResult(false, msg, errBody, "RESPONSE", (int)res.StatusCode);
            }
            return new InstagramSendResult(true, null, Mode: "RESPONSE", StatusCode: (int)res.StatusCode);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to send Instagram message via page {PageId} to {RecipientId}", pageId, recipientId);
            return new InstagramSendResult(false, ex.Message, Mode: "EXCEPTION");
        }
    }

    private static bool IsInstagramReplyWindowError(string json)
    {
        var message = ExtractFacebookErrorMessage(json);
        return json.Contains("2534022", StringComparison.OrdinalIgnoreCase)
            || json.Contains("outside of allowed window", StringComparison.OrdinalIgnoreCase)
            || json.Contains("outside the allowed window", StringComparison.OrdinalIgnoreCase)
            || json.Contains("ngo\\u00e0i", StringComparison.OrdinalIgnoreCase)
            || json.Contains("kho\\u1ea3ng th\\u1eddi gian", StringComparison.OrdinalIgnoreCase)
            || message.Contains("2534022", StringComparison.OrdinalIgnoreCase)
            || message.Contains("outside of allowed window", StringComparison.OrdinalIgnoreCase)
            || message.Contains("outside the allowed window", StringComparison.OrdinalIgnoreCase)
            || message.Contains("ngoài khoảng thời gian", StringComparison.OrdinalIgnoreCase)
            || message.Contains("ngoài khung thời gian", StringComparison.OrdinalIgnoreCase)
            || message.Contains("ngoai khoang thoi gian", StringComparison.OrdinalIgnoreCase);
    }
}
