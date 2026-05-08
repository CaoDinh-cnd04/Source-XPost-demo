namespace XPost.Infrastructure.Services;

/// <summary>Thrown when GA4 Data API returns an error during sync (e.g. 429 quota).</summary>
public sealed class Ga4SyncException : Exception
{
    public string ErrorCode { get; }

    public Ga4SyncException(string errorCode, string message) : base(message)
    {
        ErrorCode = errorCode;
    }
}
