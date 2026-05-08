using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using XPost.Application.Interfaces;

namespace XPost.Infrastructure.Services;

public class GoogleAuthService : IGoogleAuthService
{
    private readonly HttpClient _httpClient;
    private readonly ILogger<GoogleAuthService> _logger;
    private readonly string _clientId;
    private readonly string _clientSecret;
    private readonly string _redirectUri;
    private readonly string _searchConsoleScope;

    public GoogleAuthService(HttpClient httpClient, IConfiguration configuration, ILogger<GoogleAuthService> logger)
    {
        _httpClient = httpClient;
        _logger = logger;
        _clientId = configuration["Google:ClientId"] ?? "YOUR_GOOGLE_CLIENT_ID";
        _clientSecret = configuration["Google:ClientSecret"] ?? "";
        _redirectUri = configuration["Google:RedirectUri"] ?? "http://localhost:5173/marketing/google/callback";

        // Default ReadOnly: works with typical OAuth consent screens (same as before). "Full" needs the
        // https://www.googleapis.com/auth/webmasters scope added in Google Cloud Console or auth shows invalid_scope.
        var scopeMode = configuration["Google:SearchConsoleScope"]?.Trim();
        _searchConsoleScope = string.Equals(scopeMode, "Full", StringComparison.OrdinalIgnoreCase)
            ? "https://www.googleapis.com/auth/webmasters"
            : "https://www.googleapis.com/auth/webmasters.readonly";
    }

    public string GetAuthorizationUrl(string state)
    {
        var scopes = Uri.EscapeDataString(string.Join(" ", new[]
        {
            "openid", "email", "profile",
            _searchConsoleScope,
            "https://www.googleapis.com/auth/analytics.readonly"
        }));

        return "https://accounts.google.com/o/oauth2/v2/auth" +
            $"?client_id={Uri.EscapeDataString(_clientId)}" +
            $"&redirect_uri={Uri.EscapeDataString(_redirectUri)}" +
            $"&response_type=code" +
            $"&scope={scopes}" +
            $"&access_type=offline" +
            $"&prompt=consent" +
            $"&state={Uri.EscapeDataString(state)}";
    }

    public async Task<GoogleTokenResult> ExchangeCodeAsync(string code)
    {
        var content = new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["code"] = code,
            ["client_id"] = _clientId,
            ["client_secret"] = _clientSecret,
            ["redirect_uri"] = _redirectUri,
            ["grant_type"] = "authorization_code"
        });

        var response = await _httpClient.PostAsync("https://oauth2.googleapis.com/token", content);
        var json = await response.Content.ReadFromJsonAsync<JsonElement>();

        if (!response.IsSuccessStatusCode)
        {
            var error = json.TryGetProperty("error_description", out var e) ? e.GetString() : "Token exchange failed";
            return new GoogleTokenResult("", null, DateTime.UtcNow, false, error);
        }

        var accessToken = json.GetProperty("access_token").GetString()!;
        var refreshToken = json.TryGetProperty("refresh_token", out var rt) ? rt.GetString() : null;
        var expiresAt = DateTime.UtcNow.AddSeconds(json.GetProperty("expires_in").GetInt32());

        return new GoogleTokenResult(accessToken, refreshToken, expiresAt, true);
    }

    public async Task<GoogleTokenResult> RefreshAccessTokenAsync(string refreshToken)
    {
        var content = new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["refresh_token"] = refreshToken,
            ["client_id"] = _clientId,
            ["client_secret"] = _clientSecret,
            ["grant_type"] = "refresh_token"
        });

        var response = await _httpClient.PostAsync("https://oauth2.googleapis.com/token", content);
        var json = await response.Content.ReadFromJsonAsync<JsonElement>();

        if (!response.IsSuccessStatusCode)
        {
            var error = json.TryGetProperty("error_description", out var e) ? e.GetString() : "Token refresh failed";
            return new GoogleTokenResult("", refreshToken, DateTime.UtcNow, false, error);
        }

        var accessToken = json.GetProperty("access_token").GetString()!;
        var expiresAt = DateTime.UtcNow.AddSeconds(json.GetProperty("expires_in").GetInt32());

        return new GoogleTokenResult(accessToken, refreshToken, expiresAt, true);
    }

    public async Task<GoogleUserInfo> GetUserInfoAsync(string accessToken)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, "https://www.googleapis.com/oauth2/v2/userinfo");
        request.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", accessToken);

        var response = await _httpClient.SendAsync(request);
        var json = await response.Content.ReadFromJsonAsync<JsonElement>();

        return new GoogleUserInfo(
            json.GetProperty("email").GetString()!,
            json.TryGetProperty("name", out var name) ? name.GetString() : null,
            json.TryGetProperty("picture", out var pic) ? pic.GetString() : null,
            json.TryGetProperty("id", out var id) ? id.GetString() : null
        );
    }

    public async Task<bool> RevokeTokenAsync(string token)
    {
        try
        {
            var content = new FormUrlEncodedContent(new Dictionary<string, string> { ["token"] = token });
            var response = await _httpClient.PostAsync("https://oauth2.googleapis.com/revoke", content);
            if (!response.IsSuccessStatusCode)
            {
                var body = await response.Content.ReadAsStringAsync();
                _logger.LogWarning("Google token revocation returned {Status}: {Body}", response.StatusCode, body);
            }
            return response.IsSuccessStatusCode;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Google token revocation failed");
            return false;
        }
    }
}
