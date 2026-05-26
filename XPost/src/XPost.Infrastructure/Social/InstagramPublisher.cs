using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using XPost.Application.Interfaces;
using XPost.Domain.Entities;
using XPost.Domain.Enums;

namespace XPost.Infrastructure.Social;

/// <summary>
/// Publishes image/video posts to Instagram Business accounts through Meta Graph API.
/// </summary>
public class InstagramPublisher : ISocialPublisher
{
    private class MediaItem
    {
        public string Url { get; set; } = string.Empty;
        public string MediaType { get; set; } = string.Empty;
    }

    private readonly IHttpClientFactory _httpClientFactory;
    private readonly ILogger<InstagramPublisher> _logger;
    private readonly IConfiguration _configuration;
    private const string GraphApiBase = "https://graph.facebook.com/v21.0";

    public int Platform => (int)SocialPlatform.Instagram;

    public InstagramPublisher(IHttpClientFactory httpClientFactory, ILogger<InstagramPublisher> logger, IConfiguration configuration)
    {
        _httpClientFactory = httpClientFactory;
        _logger = logger;
        _configuration = configuration;
    }

    public async Task<PublishResult> PublishAsync(SocialAccount account, Post post, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(account.AccountIdentifier))
            return PublishResult.Fail("Instagram Business Account ID is missing.");
        if (string.IsNullOrWhiteSpace(account.AccessToken))
            return PublishResult.Fail("Instagram Page Access Token is missing.");

        var media = GetMedia(post).FirstOrDefault();
        if (media == null)
            return PublishResult.Fail("Instagram requires at least one image or video.");
        media.Url = ToAbsoluteUrl(media.Url);
        if (IsLocalOnlyUrl(media.Url))
            return PublishResult.Fail("Instagram requires a public media URL. Localhost files cannot be fetched by Meta; set AppConfig:ApiBaseUrl to a public HTTPS URL/tunnel.");

        var client = _httpClientFactory.CreateClient();
        var caption = string.IsNullOrWhiteSpace(post.Content) ? post.Title : post.Content;
        var contentType = (post.Str3 ?? "post").Trim().ToLowerInvariant();

        try
        {
            var createPayload = new Dictionary<string, string>
            {
                ["caption"] = caption,
                ["access_token"] = account.AccessToken
            };

            if (contentType == "story")
            {
                createPayload["media_type"] = "STORIES";
                if (media.MediaType.Equals("video", StringComparison.OrdinalIgnoreCase))
                    createPayload["video_url"] = media.Url;
                else
                    createPayload["image_url"] = media.Url;
            }
            else if (media.MediaType.Equals("video", StringComparison.OrdinalIgnoreCase) ||
                     contentType is "reel" or "bulk_reel" or "crosspost_reel")
            {
                createPayload["media_type"] = "REELS";
                createPayload["video_url"] = media.Url;
            }
            else
            {
                createPayload["image_url"] = media.Url;
            }

            var createResponse = await client.PostAsync(
                $"{GraphApiBase}/{account.AccountIdentifier}/media",
                new FormUrlEncodedContent(createPayload),
                cancellationToken);
            var createJson = await createResponse.Content.ReadAsStringAsync(cancellationToken);
            if (!createResponse.IsSuccessStatusCode)
                return PublishResult.Fail($"Instagram: {ExtractErrorMessage(createJson)}");

            var createDoc = JsonSerializer.Deserialize<JsonElement>(createJson);
            var creationId = createDoc.TryGetProperty("id", out var idProp) ? idProp.GetString() : null;
            if (string.IsNullOrWhiteSpace(creationId))
                return PublishResult.Fail("Instagram did not return a media creation ID.");

            if (createPayload.ContainsKey("video_url"))
            {
                const int maxAttempts = 20;
                const int pollDelayMs = 3000;
                bool finished = false;
                for (int attempt = 0; attempt < maxAttempts; attempt++)
                {
                    if (attempt > 0) await Task.Delay(pollDelayMs, cancellationToken);
                    var statusRes = await client.GetStringAsync(
                        $"{GraphApiBase}/{creationId}?fields=status_code,status&access_token={Uri.EscapeDataString(account.AccessToken)}",
                        cancellationToken);
                    var statusDoc = JsonSerializer.Deserialize<JsonElement>(statusRes);
                    var statusCode = statusDoc.TryGetProperty("status_code", out var sc) ? sc.GetString() : null;
                    if (statusCode == "FINISHED") { finished = true; break; }
                    if (statusCode is "ERROR" or "EXPIRED")
                    {
                        var statusMsg = statusDoc.TryGetProperty("status", out var sm) ? sm.GetString() : "processing failed";
                        return PublishResult.Fail($"Instagram video processing failed: {statusMsg}");
                    }
                }
                if (!finished)
                    return PublishResult.Fail("Instagram video processing timed out. Please try again.");
            }

            var publishResponse = await client.PostAsync(
                $"{GraphApiBase}/{account.AccountIdentifier}/media_publish",
                new FormUrlEncodedContent(new Dictionary<string, string>
                {
                    ["creation_id"] = creationId,
                    ["access_token"] = account.AccessToken
                }),
                cancellationToken);
            var publishJson = await publishResponse.Content.ReadAsStringAsync(cancellationToken);
            if (!publishResponse.IsSuccessStatusCode)
                return PublishResult.Fail($"Instagram: {ExtractErrorMessage(publishJson)}");

            var publishDoc = JsonSerializer.Deserialize<JsonElement>(publishJson);
            var mediaId = publishDoc.TryGetProperty("id", out var mediaIdProp) ? mediaIdProp.GetString() : null;
            _logger.LogInformation("Published post {PostId} to Instagram account {AccountId}: {MediaId}", post.Id, account.AccountIdentifier, mediaId);
            return PublishResult.Ok(mediaId != null ? $"https://www.instagram.com/p/{mediaId}" : "https://www.instagram.com/", mediaId);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to publish post {PostId} to Instagram account {AccountId}", post.Id, account.AccountIdentifier);
            return PublishResult.Fail($"Instagram API error: {ex.Message}");
        }
    }

    private string ToAbsoluteUrl(string url)
    {
        if (url.StartsWith("http", StringComparison.OrdinalIgnoreCase)) return url;
        var baseUrl = _configuration["AppConfig:ApiBaseUrl"]?.TrimEnd('/');
        return string.IsNullOrWhiteSpace(baseUrl) ? url : $"{baseUrl}{url}";
    }

    private static bool IsLocalOnlyUrl(string url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri)) return true;
        return uri.IsLoopback || uri.Host.Equals("localhost", StringComparison.OrdinalIgnoreCase);
    }

    public async Task<bool> ValidateCredentialsAsync(SocialAccount account, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(account.AccountIdentifier) || string.IsNullOrWhiteSpace(account.AccessToken))
            return false;

        var client = _httpClientFactory.CreateClient();
        var response = await client.GetAsync($"{GraphApiBase}/{account.AccountIdentifier}?fields=id,username&access_token={Uri.EscapeDataString(account.AccessToken)}", cancellationToken);
        return response.IsSuccessStatusCode;
    }

    private static List<MediaItem> GetMedia(Post post)
    {
        var items = new List<MediaItem>();

        if (!string.IsNullOrWhiteSpace(post.MediaJson))
        {
            try
            {
                var media = JsonSerializer.Deserialize<List<MediaItem>>(post.MediaJson, new JsonSerializerOptions { PropertyNameCaseInsensitive = true });
                if (media != null)
                    items.AddRange(media.Where(x => !string.IsNullOrWhiteSpace(x.Url)));
            }
            catch
            {
                // Ignore malformed optional gallery JSON and use the featured image when available.
            }
        }

        if (!string.IsNullOrWhiteSpace(post.FeaturedImageUrl) &&
            !items.Any(x => SameMediaUrl(x.Url, post.FeaturedImageUrl)))
        {
            items.Add(new MediaItem
            {
                Url = post.FeaturedImageUrl,
                MediaType = InferMediaType(post.FeaturedImageUrl)
            });
        }

        return items
            .Select(x => new MediaItem { Url = x.Url, MediaType = NormalizeMediaType(x.MediaType, x.Url) })
            .GroupBy(x => NormalizeUrlForCompare(x.Url))
            .Select(g => g.OrderByDescending(x => x.MediaType.Equals("video", StringComparison.OrdinalIgnoreCase)).First())
            .ToList();
    }

    private static bool SameMediaUrl(string left, string right) =>
        string.Equals(NormalizeUrlForCompare(left), NormalizeUrlForCompare(right), StringComparison.OrdinalIgnoreCase);

    private static string NormalizeUrlForCompare(string url)
    {
        if (Uri.TryCreate(url, UriKind.Absolute, out var uri))
            return uri.LocalPath;
        return url;
    }

    private static string NormalizeMediaType(string mediaType, string url)
    {
        if (mediaType.Equals("video", StringComparison.OrdinalIgnoreCase)) return "video";
        if (mediaType.Equals("image", StringComparison.OrdinalIgnoreCase)) return "image";
        return InferMediaType(url);
    }

    private static string InferMediaType(string url)
    {
        var path = Uri.TryCreate(url, UriKind.Absolute, out var uri) ? uri.LocalPath : url;
        var ext = Path.GetExtension(path).ToLowerInvariant();
        return ext is ".mp4" or ".mov" or ".m4v" or ".webm" or ".avi" ? "video" : "image";
    }

    private static string ExtractErrorMessage(string json)
    {
        try
        {
            var doc = JsonSerializer.Deserialize<JsonElement>(json);
            if (doc.TryGetProperty("error", out var errorObj) && errorObj.TryGetProperty("message", out var msg))
                return msg.GetString() ?? "Unknown error";
        }
        catch { }
        return "Unknown Instagram API error";
    }
}
