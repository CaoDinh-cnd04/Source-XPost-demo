using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using XPost.Application.Interfaces;
using XPost.Domain.Entities;
using XPost.Domain.Enums;

namespace XPost.Infrastructure.Social;

/// <summary>
/// Publishes content to Telegram channels/groups via Bot API.
/// Uses Bot Token stored in AccessToken and Chat ID in AccountIdentifier.
/// </summary>
public class TelegramPublisher : ISocialPublisher
{
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly ILogger<TelegramPublisher> _logger;
    private readonly IConfiguration _configuration;
    private const string TelegramApiBase = "https://api.telegram.org";

    public int Platform => (int)SocialPlatform.Telegram;

    public TelegramPublisher(IHttpClientFactory httpClientFactory, ILogger<TelegramPublisher> logger, IConfiguration configuration)
    {
        _httpClientFactory = httpClientFactory;
        _logger = logger;
        _configuration = configuration;
    }

    public async Task<PublishResult> PublishAsync(SocialAccount account, Post post, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrEmpty(account.AccessToken))
            return PublishResult.Fail("Telegram Bot Token is missing.");

        if (string.IsNullOrEmpty(account.AccountIdentifier))
            return PublishResult.Fail("Telegram Chat ID is missing.");

        var client = _httpClientFactory.CreateClient();
        var botToken = account.AccessToken;
        var chatId = account.AccountIdentifier;

        try
        {
            // Build message content with HTML formatting
            var textBuilder = new StringBuilder();

            if (!string.IsNullOrEmpty(post.Title))
                textBuilder.AppendLine($"<b>{EscapeHtml(post.Title)}</b>");

            if (!string.IsNullOrEmpty(post.Content))
            {
                textBuilder.AppendLine();
                textBuilder.Append(EscapeHtml(StripHtmlTags(post.Content)));
            }

            var text = textBuilder.ToString().Trim();

            // If has featured image, send as photo; otherwise send as text
            if (!string.IsNullOrEmpty(post.FeaturedImageUrl))
            {
                var photoUrl = post.FeaturedImageUrl;
                if (!photoUrl.StartsWith("http", StringComparison.OrdinalIgnoreCase))
                {
                    var baseUrl = _configuration["AppConfig:ApiBaseUrl"]?.TrimEnd('/');
                    if (!string.IsNullOrEmpty(baseUrl))
                    {
                        photoUrl = $"{baseUrl}{photoUrl}";
                    }
                }
                return await SendPhotoAsync(client, botToken, chatId, text, photoUrl, cancellationToken);
            }

            return await SendMessageAsync(client, botToken, chatId, text, cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to publish post {PostId} to Telegram chat {ChatId}", post.Id, chatId);
            return PublishResult.Fail($"Telegram API error: {ex.Message}");
        }
    }

    private async Task<PublishResult> SendMessageAsync(
        HttpClient client, string botToken, string chatId, string text, CancellationToken ct)
    {
        var url = $"{TelegramApiBase}/bot{botToken}/sendMessage";
        var payload = new
        {
            chat_id = chatId,
            text,
            parse_mode = "HTML",
            disable_web_page_preview = false
        };

        var response = await client.PostAsJsonAsync(url, payload, ct);
        var json = await response.Content.ReadAsStringAsync(ct);

        if (!response.IsSuccessStatusCode)
        {
            _logger.LogWarning("Telegram API error: {StatusCode} — {Body}", response.StatusCode, json);
            return PublishResult.Fail($"Telegram: {ExtractErrorDescription(json)}");
        }

        var result = JsonSerializer.Deserialize<JsonElement>(json);
        var messageId = result.TryGetProperty("result", out var resultObj)
            && resultObj.TryGetProperty("message_id", out var msgId)
            ? msgId.GetInt32().ToString()
            : null;

        _logger.LogInformation("Sent message to Telegram chat {ChatId}, message ID: {MessageId}", chatId, messageId);
        return PublishResult.Ok($"https://t.me/c/{chatId}/{messageId}", messageId);
    }

    private async Task<PublishResult> SendPhotoAsync(
        HttpClient client, string botToken, string chatId, string caption, string photoUrl, CancellationToken ct)
    {
        var url = $"{TelegramApiBase}/bot{botToken}/sendPhoto";
        var payload = new
        {
            chat_id = chatId,
            photo = photoUrl,
            caption,
            parse_mode = "HTML"
        };

        var response = await client.PostAsJsonAsync(url, payload, ct);
        var json = await response.Content.ReadAsStringAsync(ct);

        if (!response.IsSuccessStatusCode)
        {
            _logger.LogWarning("Telegram photo API error: {StatusCode} — {Body}", response.StatusCode, json);
            return PublishResult.Fail($"Telegram: {ExtractErrorDescription(json)}");
        }

        var result = JsonSerializer.Deserialize<JsonElement>(json);
        var messageId = result.TryGetProperty("result", out var resultObj)
            && resultObj.TryGetProperty("message_id", out var msgId)
            ? msgId.GetInt32().ToString()
            : null;

        _logger.LogInformation("Sent photo to Telegram chat {ChatId}, message ID: {MessageId}", chatId, messageId);
        return PublishResult.Ok($"https://t.me/c/{chatId}/{messageId}", messageId);
    }

    public async Task<bool> ValidateCredentialsAsync(SocialAccount account, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrEmpty(account.AccessToken)) return false;

        var client = _httpClientFactory.CreateClient();
        var url = $"{TelegramApiBase}/bot{account.AccessToken}/getMe";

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

    private static string EscapeHtml(string text)
    {
        return text
            .Replace("&", "&amp;")
            .Replace("<", "&lt;")
            .Replace(">", "&gt;");
    }

    private static string StripHtmlTags(string html)
    {
        return System.Text.RegularExpressions.Regex.Replace(html, "<[^>]*>", string.Empty);
    }

    private static string ExtractErrorDescription(string json)
    {
        try
        {
            var doc = JsonSerializer.Deserialize<JsonElement>(json);
            if (doc.TryGetProperty("description", out var desc))
                return desc.GetString() ?? "Unknown error";
        }
        catch { }
        return "Unknown Telegram API error";
    }
}
