namespace XPost.Application.DTOs.Marketing;

public class GoogleConnectionDto
{
    public Guid Id { get; set; }
    public string GoogleEmail { get; set; } = null!;
    public bool IsActive { get; set; }
    public DateTime TokenExpiresAtUtc { get; set; }
    public bool TokenExpired => DateTime.UtcNow >= TokenExpiresAtUtc;
    public int GscSiteCount { get; set; }
    public int Ga4PropertyCount { get; set; }
    public DateTime CreatedAt { get; set; }
}

public class ConnectGoogleRequest
{
    public string Code { get; set; } = null!;
    public string? State { get; set; }
}

public class AiInsightRequest
{
    public string DataContext { get; set; } = null!;
    public string? Language { get; set; }
}
