using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Configuration;
using XPost.Application.Interfaces;
using XPost.Domain.Entities;
using XPost.Domain.Enums;

namespace XPost.Infrastructure.Social;

/// <summary>
/// Publishes content to Facebook Pages via Graph API.
/// Supports text posts, single photo, multi-photo (albums), and videos.
/// </summary>
public class FacebookPublisher : ISocialPublisher
{
    private class MediaItem
    {
        [System.Text.Json.Serialization.JsonPropertyName("url")]
        public string Url { get; set; } = string.Empty;

        [System.Text.Json.Serialization.JsonPropertyName("mediaType")]
        public string MediaType { get; set; } = string.Empty;
    }

    private readonly IHttpClientFactory _httpClientFactory;
    private readonly ILogger<FacebookPublisher> _logger;
    private readonly IConfiguration _configuration;
    private readonly IWebHostEnvironment _environment;
    private const string GraphApiBase = "https://graph.facebook.com/v21.0";

    public int Platform => (int)SocialPlatform.Facebook;

    public FacebookPublisher(IHttpClientFactory httpClientFactory, ILogger<FacebookPublisher> logger, IConfiguration configuration, IWebHostEnvironment environment)
    {
        _httpClientFactory = httpClientFactory;
        _logger = logger;
        _configuration = configuration;
        _environment = environment;
    }

    public async Task<PublishResult> PublishAsync(SocialAccount account, Post post, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrEmpty(account.AccessToken))
            return PublishResult.Fail("Facebook Access Token is missing.");

        if (string.IsNullOrEmpty(account.AccountIdentifier))
            return PublishResult.Fail("Facebook Page ID is missing.");

        var client = _httpClientFactory.CreateClient();
        var pageId = account.AccountIdentifier;
        var accessToken = account.AccessToken;

        try
        {
            // Build the message content
            var message = !string.IsNullOrEmpty(post.Content)
                ? post.Content
                : post.Title;
            var linkUrl = string.IsNullOrWhiteSpace(post.Str1) ? null : post.Str1.Trim();
            var privacy = string.IsNullOrWhiteSpace(post.Str2) ? "public" : post.Str2.Trim();
            var contentType = string.IsNullOrWhiteSpace(post.Str3) ? "post" : post.Str3.Trim().ToLowerInvariant();
            if (!string.IsNullOrWhiteSpace(linkUrl) && !message.Contains(linkUrl, StringComparison.OrdinalIgnoreCase))
                message = $"{message}\n\n{linkUrl}";

            var allMedia = new List<MediaItem>();

            // Parse MediaJson first because it carries the true media type from the uploader.
            if (!string.IsNullOrEmpty(post.MediaJson))
            {
                try
                {
                    var items = JsonSerializer.Deserialize<List<MediaItem>>(post.MediaJson);
                    if (items != null)
                    {
                        allMedia.AddRange(items.Where(x => !string.IsNullOrEmpty(x.Url)));
                    }
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "Failed to parse MediaJson for post {PostId}. Ignoring gallery media.", post.Id);
                }
            }

            // Add FeaturedImageUrl only when it is not already in MediaJson. Infer type so videos are not posted as photos.
            if (!string.IsNullOrEmpty(post.FeaturedImageUrl) &&
                !allMedia.Any(x => SameMediaUrl(x.Url, post.FeaturedImageUrl)))
            {
                allMedia.Add(new MediaItem
                {
                    Url = post.FeaturedImageUrl,
                    MediaType = InferMediaType(post.FeaturedImageUrl)
                });
            }

            foreach (var item in allMedia)
                item.MediaType = NormalizeMediaType(item.MediaType, item.Url);

            // Clean up URLs to be absolute for external URL publishing.
            var baseUrl = _configuration["AppConfig:ApiBaseUrl"]?.TrimEnd('/');
            foreach (var item in allMedia)
            {
                if (!item.Url.StartsWith("http", StringComparison.OrdinalIgnoreCase) && !string.IsNullOrEmpty(baseUrl))
                {
                    item.Url = $"{baseUrl}{item.Url}";
                }
            }

            // Make distinct by URL
            var distinctMedia = allMedia
                .GroupBy(x => NormalizeUrlForCompare(x.Url))
                .Select(g => g.OrderByDescending(x => x.MediaType.Equals("video", StringComparison.OrdinalIgnoreCase)).First())
                .ToList();

            var videos = distinctMedia.Where(x => x.MediaType == "video").ToList();
            var images = distinctMedia.Where(x => x.MediaType == "image").ToList();

            // Priority 1: If there is at least 1 video, upload the first video.
            // (Facebook Graph API does not natively support mixing photos and videos in standard feed posts easily)
            if (videos.Count > 0)
            {
                return await PublishVideoPostAsync(client, pageId, accessToken, message, videos.First().Url, privacy, contentType, cancellationToken);
            }

            // Priority 2: Multiple images (Max 10)
            if (images.Count > 1)
            {
                var topImages = images.Take(10).Select(x => x.Url).ToList();
                return await PublishMultiPhotoPostAsync(client, pageId, accessToken, message, topImages, privacy, cancellationToken);
            }

            // Priority 3: Single image
            if (images.Count == 1)
            {
                return await PublishPhotoPostAsync(client, pageId, accessToken, message, images.First().Url, privacy, cancellationToken);
            }

            // Priority 4: Text only
            return await PublishTextPostAsync(client, pageId, accessToken, message, linkUrl, privacy, cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to publish post {PostId} to Facebook page {PageId}", post.Id, pageId);
            return PublishResult.Fail($"Facebook API error: {ex.Message}");
        }
    }

    private async Task<PublishResult> PublishTextPostAsync(
        HttpClient client, string pageId, string accessToken, string message, string? linkUrl, string privacy, CancellationToken ct)
    {
        var url = $"{GraphApiBase}/{pageId}/feed";
        var payload = new Dictionary<string, string>
        {
            ["message"] = message,
            ["access_token"] = accessToken
        };
        if (!string.IsNullOrWhiteSpace(linkUrl))
            payload["link"] = linkUrl;
        ApplyPrivacy(payload, privacy);

        var response = await client.PostAsync(url, new FormUrlEncodedContent(payload), ct);
        var json = await response.Content.ReadAsStringAsync(ct);

        if (!response.IsSuccessStatusCode)
        {
            _logger.LogWarning("Facebook API error: {StatusCode} — {Body}", response.StatusCode, json);
            var errorMsg = ExtractErrorMessage(json);
            return PublishResult.Fail($"Facebook: {errorMsg}");
        }

        var result = JsonSerializer.Deserialize<JsonElement>(json);
        var postId = result.TryGetProperty("id", out var idProp) ? idProp.GetString() : null;
        var publishedUrl = $"https://www.facebook.com/{postId}";

        _logger.LogInformation("Published text post to Facebook page {PageId}, post ID: {PostId}", pageId, postId);
        return PublishResult.Ok(publishedUrl, postId);
    }

    private async Task<PublishResult> PublishPhotoPostAsync(
        HttpClient client, string pageId, string accessToken, string message, string imageUrl, string privacy, CancellationToken ct)
    {
        var url = $"{GraphApiBase}/{pageId}/photos";
        if (TryResolveLocalUploadPath(imageUrl, out var localPath))
        {
            using var form = new MultipartFormDataContent();
            form.Add(new StringContent(message), "message");
            form.Add(new StringContent(accessToken), "access_token");
            ApplyPrivacy(form, privacy);
            await using var stream = File.OpenRead(localPath);
            form.Add(new StreamContent(stream), "source", Path.GetFileName(localPath));

            var uploadResponse = await client.PostAsync(url, form, ct);
            var uploadJson = await uploadResponse.Content.ReadAsStringAsync(ct);
            if (!uploadResponse.IsSuccessStatusCode)
            {
                _logger.LogWarning("Facebook local photo API error: {StatusCode} — {Body}", uploadResponse.StatusCode, uploadJson);
                return PublishResult.Fail($"Facebook: {ExtractErrorMessage(uploadJson)}");
            }

            var uploadResult = JsonSerializer.Deserialize<JsonElement>(uploadJson);
            var localPostId = uploadResult.TryGetProperty("post_id", out var localPid)
                ? localPid.GetString()
                : uploadResult.TryGetProperty("id", out var localId) ? localId.GetString() : null;
            return PublishResult.Ok($"https://www.facebook.com/{localPostId}", localPostId);
        }

        var payload = new Dictionary<string, string>
        {
            ["message"] = message,
            ["url"] = imageUrl,
            ["access_token"] = accessToken
        };
        ApplyPrivacy(payload, privacy);

        var response = await client.PostAsync(url, new FormUrlEncodedContent(payload), ct);
        var json = await response.Content.ReadAsStringAsync(ct);

        if (!response.IsSuccessStatusCode)
        {
            _logger.LogWarning("Facebook photo API error: {StatusCode} — {Body}", response.StatusCode, json);
            var errorMsg = ExtractErrorMessage(json);
            return PublishResult.Fail($"Facebook: {errorMsg}");
        }

        var result = JsonSerializer.Deserialize<JsonElement>(json);
        var postId = result.TryGetProperty("post_id", out var pidProp)
            ? pidProp.GetString()
            : result.TryGetProperty("id", out var idProp) ? idProp.GetString() : null;

        var publishedUrl = $"https://www.facebook.com/{postId}";

        _logger.LogInformation("Published photo post to Facebook page {PageId}, post ID: {PostId}", pageId, postId);
        return PublishResult.Ok(publishedUrl, postId);
    }

    private async Task<PublishResult> PublishMultiPhotoPostAsync(
        HttpClient client, string pageId, string accessToken, string message, List<string> imageUrls, string privacy, CancellationToken ct)
    {
        var uploadedPhotoIds = new List<string>();

        // Step 1: Upload photos as unpublished
        foreach (var url in imageUrls)
        {
            var uploadUrl = $"{GraphApiBase}/{pageId}/photos";
            HttpResponseMessage res;
            string json;
            if (TryResolveLocalUploadPath(url, out var localPath))
            {
                using var form = new MultipartFormDataContent();
                form.Add(new StringContent("false"), "published");
                form.Add(new StringContent(accessToken), "access_token");
                await using var stream = File.OpenRead(localPath);
                form.Add(new StreamContent(stream), "source", Path.GetFileName(localPath));
                res = await client.PostAsync(uploadUrl, form, ct);
                json = await res.Content.ReadAsStringAsync(ct);
            }
            else
            {
                var payload = new Dictionary<string, string>
                {
                    ["url"] = url,
                    ["published"] = "false",
                    ["access_token"] = accessToken
                };
                res = await client.PostAsync(uploadUrl, new FormUrlEncodedContent(payload), ct);
                json = await res.Content.ReadAsStringAsync(ct);
            }

            if (res.IsSuccessStatusCode)
            {
                var result = JsonSerializer.Deserialize<JsonElement>(json);
                if (result.TryGetProperty("id", out var idProp))
                {
                    uploadedPhotoIds.Add(idProp.GetString()!);
                }
            }
            else
            {
                _logger.LogWarning("Failed to upload unpublished photo {Url}: {Json}", url, json);
            }
        }

        if (uploadedPhotoIds.Count == 0)
        {
            return PublishResult.Fail("Failed to upload any photos for the multi-photo post.");
        }

        // Step 2: Publish feed post attaching all photo IDs
        var feedUrl = $"{GraphApiBase}/{pageId}/feed";
        var dict = new Dictionary<string, string>
        {
            ["message"] = message,
            ["access_token"] = accessToken
        };
        ApplyPrivacy(dict, privacy);

        // Graph API requires an array of JSON objects for attached_media
        // E.g. attached_media=[{"media_fbid":"123"}, {"media_fbid":"456"}]
        var attachedMediaList = uploadedPhotoIds.Select(id => new { media_fbid = id }).ToList();
        dict["attached_media"] = JsonSerializer.Serialize(attachedMediaList);

        var finalRes = await client.PostAsync(feedUrl, new FormUrlEncodedContent(dict), ct);
        var finalJson = await finalRes.Content.ReadAsStringAsync(ct);

        if (!finalRes.IsSuccessStatusCode)
        {
            _logger.LogWarning("Facebook multi-photo API error: {StatusCode} — {Body}", finalRes.StatusCode, finalJson);
            var errorMsg = ExtractErrorMessage(finalJson);
            return PublishResult.Fail($"Facebook: {errorMsg}");
        }

        var feedResult = JsonSerializer.Deserialize<JsonElement>(finalJson);
        var postId = feedResult.TryGetProperty("id", out var fIdProp) ? fIdProp.GetString() : null;
        var publishedUrl = $"https://www.facebook.com/{postId}";

        _logger.LogInformation("Published multi-photo post to Facebook page {PageId}, post ID: {PostId}", pageId, postId);
        return PublishResult.Ok(publishedUrl, postId);
    }

    private async Task<PublishResult> PublishVideoPostAsync(
        HttpClient client, string pageId, string accessToken, string message, string videoUrl, string privacy, string contentType, CancellationToken ct)
    {
        var url = $"{GraphApiBase}/{pageId}/videos";
        if (TryResolveLocalUploadPath(videoUrl, out var localPath))
        {
            using var form = new MultipartFormDataContent();
            form.Add(new StringContent(message), "description");
            form.Add(new StringContent(accessToken), "access_token");
            ApplyPrivacy(form, privacy);
            await using var stream = File.OpenRead(localPath);
            form.Add(new StreamContent(stream), "source", Path.GetFileName(localPath));

            var uploadResponse = await client.PostAsync(url, form, ct);
            var uploadJson = await uploadResponse.Content.ReadAsStringAsync(ct);
            if (!uploadResponse.IsSuccessStatusCode)
            {
                _logger.LogWarning("Facebook local video API error: {StatusCode} — {Body}", uploadResponse.StatusCode, uploadJson);
                return PublishResult.Fail($"Facebook: {ExtractErrorMessage(uploadJson)}");
            }

            var uploadResult = JsonSerializer.Deserialize<JsonElement>(uploadJson);
            var localVideoId = uploadResult.TryGetProperty("id", out var localId) ? localId.GetString() : null;
            var localPublishedUrl = contentType is "reel" or "bulk_reel" or "crosspost_reel"
                ? $"https://www.facebook.com/reel/{localVideoId}"
                : $"https://www.facebook.com/{pageId}/videos/{localVideoId}";
            return PublishResult.Ok(localPublishedUrl, localVideoId);
        }

        var payload = new Dictionary<string, string>
        {
            ["description"] = message,
            ["file_url"] = videoUrl,
            ["access_token"] = accessToken
        };
        ApplyPrivacy(payload, privacy);

        var response = await client.PostAsync(url, new FormUrlEncodedContent(payload), ct);
        var json = await response.Content.ReadAsStringAsync(ct);

        if (!response.IsSuccessStatusCode)
        {
            _logger.LogWarning("Facebook video API error: {StatusCode} — {Body}", response.StatusCode, json);
            var errorMsg = ExtractErrorMessage(json);
            return PublishResult.Fail($"Facebook: {errorMsg}");
        }

        var result = JsonSerializer.Deserialize<JsonElement>(json);
        var videoId = result.TryGetProperty("id", out var idProp) ? idProp.GetString() : null;

        var publishedUrl = contentType is "reel" or "bulk_reel" or "crosspost_reel"
            ? $"https://www.facebook.com/reel/{videoId}"
            : $"https://www.facebook.com/{pageId}/videos/{videoId}";

        _logger.LogInformation("Published video post to Facebook page {PageId}, video ID: {VideoId}", pageId, videoId);
        return PublishResult.Ok(publishedUrl, videoId);
    }

    public async Task<bool> ValidateCredentialsAsync(SocialAccount account, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrEmpty(account.AccessToken)) return false;

        var client = _httpClientFactory.CreateClient();
        var url = $"{GraphApiBase}/me?access_token={account.AccessToken}";

        try
        {
            var response = await client.GetAsync(url, cancellationToken);
            return response.IsSuccessStatusCode;
        }
        catch
        {
            return false;
        }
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
        return "Unknown Facebook API error";
    }

    private void ApplyPrivacy(Dictionary<string, string> payload, string? overridePrivacy)
    {
        var privacy = (overridePrivacy ?? "").Trim();
        if (string.IsNullOrWhiteSpace(privacy)) return;
        if (privacy.Equals("unpublished", StringComparison.OrdinalIgnoreCase) ||
            privacy.Equals("private", StringComparison.OrdinalIgnoreCase))
        {
            payload["published"] = "false";
            return;
        }
    }

    private static void ApplyPrivacy(MultipartFormDataContent payload, string? overridePrivacy)
    {
        var privacy = (overridePrivacy ?? "").Trim();
        if (string.IsNullOrWhiteSpace(privacy)) return;
        if (privacy.Equals("unpublished", StringComparison.OrdinalIgnoreCase) ||
            privacy.Equals("private", StringComparison.OrdinalIgnoreCase))
        {
            payload.Add(new StringContent("false"), "published");
        }
    }

    private bool TryResolveLocalUploadPath(string url, out string path)
    {
        path = string.Empty;
        var localPath = url;
        if (Uri.TryCreate(url, UriKind.Absolute, out var absoluteUri))
        {
            var configuredBase = _configuration["AppConfig:ApiBaseUrl"];
            var isConfiguredApi = Uri.TryCreate(configuredBase, UriKind.Absolute, out var apiUri) &&
                                  string.Equals(absoluteUri.Host, apiUri.Host, StringComparison.OrdinalIgnoreCase) &&
                                  absoluteUri.Port == apiUri.Port;
            if (!absoluteUri.IsLoopback && !isConfiguredApi) return false;
            localPath = absoluteUri.LocalPath;
        }

        if (!localPath.StartsWith("/uploads/", StringComparison.OrdinalIgnoreCase)) return false;
        var wwwRoot = _environment.WebRootPath ?? Path.Combine(_environment.ContentRootPath, "wwwroot");
        var candidate = Path.GetFullPath(Path.Combine(wwwRoot, Uri.UnescapeDataString(localPath.TrimStart('/').Replace('/', Path.DirectorySeparatorChar))));
        var root = Path.GetFullPath(wwwRoot);
        if (!candidate.StartsWith(root, StringComparison.OrdinalIgnoreCase) || !File.Exists(candidate)) return false;
        path = candidate;
        return true;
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
}
