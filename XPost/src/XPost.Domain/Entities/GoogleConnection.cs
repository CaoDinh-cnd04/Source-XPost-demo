using XPost.Domain.Common;
using XPost.Domain.Interfaces;

namespace XPost.Domain.Entities;

public class GoogleConnection : BaseEntity, IMultiTenant
{
    public Guid? TenantId { get; set; }
    public string UserId { get; set; } = null!;
    public string GoogleEmail { get; set; } = null!;
    public string? GoogleAccountId { get; set; }
    public string AccessToken { get; set; } = null!;
    public string? RefreshToken { get; set; }
    public DateTime TokenExpiresAtUtc { get; set; }
    public bool IsActive { get; set; } = true;

    public ApplicationUser User { get; set; } = null!;
    public ICollection<GscSite> GscSites { get; set; } = new List<GscSite>();
    public ICollection<Ga4Property> Ga4Properties { get; set; } = new List<Ga4Property>();
}
