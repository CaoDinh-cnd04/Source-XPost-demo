using System;

namespace XPost.Application.DTOs;

public class SocialAccountDto
{
    public Guid Id { get; set; }
    public string UserId { get; set; } = string.Empty;
    public int Platform { get; set; }
    public string AccountName { get; set; } = string.Empty;
    public string? AccountIdentifier { get; set; }
    public string? AvatarUrl { get; set; }
    public string? ApiBaseUrl { get; set; }
    public string? ApiPostEndpoint { get; set; }
    public string? ApiMethod { get; set; }
    public int? AuthType { get; set; }
    public string? CustomHeadersJson { get; set; }
    public string? FieldMappingJson { get; set; }
    public bool IsActive { get; set; }
    public DateTime CreatedAtUtc { get; set; }
}
