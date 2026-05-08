using Microsoft.AspNetCore.DataProtection;

namespace XPost.Infrastructure.Services;

public interface ITokenProtectionService
{
    string Protect(string plainText);
    string? Unprotect(string cipherText);
}

public class TokenProtectionService : ITokenProtectionService
{
    private readonly IDataProtector _protector;

    public TokenProtectionService(IDataProtectionProvider provider)
    {
        _protector = provider.CreateProtector("XPost.GoogleRefreshToken.v1");
    }

    public string Protect(string plainText) => _protector.Protect(plainText);

    public string? Unprotect(string cipherText)
    {
        try { return _protector.Unprotect(cipherText); }
        catch { return null; }
    }
}
