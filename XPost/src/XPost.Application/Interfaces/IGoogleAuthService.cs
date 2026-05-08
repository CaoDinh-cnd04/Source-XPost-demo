namespace XPost.Application.Interfaces;

public interface IGoogleAuthService
{
    string GetAuthorizationUrl(string state);
    Task<GoogleTokenResult> ExchangeCodeAsync(string code);
    Task<GoogleTokenResult> RefreshAccessTokenAsync(string refreshToken);
    Task<GoogleUserInfo> GetUserInfoAsync(string accessToken);
    /// <summary>Gọi Google token revocation endpoint, thu hồi access hoặc refresh token.</summary>
    Task<bool> RevokeTokenAsync(string token);
}

public record GoogleTokenResult(string AccessToken, string? RefreshToken, DateTime ExpiresAtUtc, bool Success, string? Error = null);
public record GoogleUserInfo(string Email, string? Name, string? Picture, string? Id);
