using System.Collections.Concurrent;

namespace XPost.Infrastructure.Social;

public sealed class AuthorInfo
{
    public string ActorId { get; set; } = "";
    public string? Name { get; set; }
    public string? Picture { get; set; }
    public string Source { get; set; } = "graph";
    public DateTime LastSeenAtUtc { get; set; } = DateTime.UtcNow;
}

/// <summary>
/// Singleton in-memory cache lưu thông tin author (tên, avatar) từ webhook và Graph API.
/// Dữ liệu này dùng để bổ sung vào comment/message khi Meta Graph không trả about field.
/// </summary>
public sealed class SocialAuthorCacheService
{
    // key: "pageId:actorId"
    private readonly ConcurrentDictionary<string, AuthorInfo> _cache = new(StringComparer.OrdinalIgnoreCase);
    private readonly ConcurrentDictionary<string, AuthorInfo> _commentAuthorCache = new(StringComparer.OrdinalIgnoreCase);

    private static string Key(string pageId, string actorId) => $"{pageId}:{actorId}";

    public void Upsert(string pageId, string actorId, string? name, string? picture, string source = "webhook")
    {
        if (string.IsNullOrWhiteSpace(pageId) || string.IsNullOrWhiteSpace(actorId)) return;

        var key = Key(pageId, actorId);
        _cache.AddOrUpdate(
            key,
            _ => new AuthorInfo
            {
                ActorId = actorId,
                Name = string.IsNullOrWhiteSpace(name) ? null : name.Trim(),
                Picture = string.IsNullOrWhiteSpace(picture) ? null : picture.Trim(),
                Source = source,
                LastSeenAtUtc = DateTime.UtcNow
            },
            (_, existing) =>
            {
                if (!string.IsNullOrWhiteSpace(name)) existing.Name = name.Trim();
                if (!string.IsNullOrWhiteSpace(picture)) existing.Picture = picture.Trim();
                existing.Source = source;
                existing.LastSeenAtUtc = DateTime.UtcNow;
                return existing;
            });
    }

    public AuthorInfo? TryGet(string pageId, string actorId)
    {
        if (string.IsNullOrWhiteSpace(pageId) || string.IsNullOrWhiteSpace(actorId)) return null;
        return _cache.TryGetValue(Key(pageId, actorId), out var info) ? info : null;
    }

    public void UpsertCommentAuthor(string pageId, string commentId, string? actorId, string? name, string? picture, string source = "webhook")
    {
        if (string.IsNullOrWhiteSpace(pageId) || string.IsNullOrWhiteSpace(commentId)) return;
        if (string.IsNullOrWhiteSpace(actorId) && string.IsNullOrWhiteSpace(name) && string.IsNullOrWhiteSpace(picture)) return;

        var info = new AuthorInfo
        {
            ActorId = string.IsNullOrWhiteSpace(actorId) ? "" : actorId.Trim(),
            Name = string.IsNullOrWhiteSpace(name) ? null : name.Trim(),
            Picture = string.IsNullOrWhiteSpace(picture) ? null : picture.Trim(),
            Source = source,
            LastSeenAtUtc = DateTime.UtcNow
        };
        _commentAuthorCache.AddOrUpdate(
            Key(pageId, commentId),
            info,
            (_, existing) =>
            {
                if (!string.IsNullOrWhiteSpace(info.ActorId)) existing.ActorId = info.ActorId;
                if (!string.IsNullOrWhiteSpace(info.Name)) existing.Name = info.Name;
                if (!string.IsNullOrWhiteSpace(info.Picture)) existing.Picture = info.Picture;
                existing.Source = source;
                existing.LastSeenAtUtc = DateTime.UtcNow;
                return existing;
            });

        if (!string.IsNullOrWhiteSpace(actorId))
            Upsert(pageId, actorId, name, picture, source);
    }

    public AuthorInfo? TryGetCommentAuthor(string pageId, string commentId)
    {
        if (string.IsNullOrWhiteSpace(pageId) || string.IsNullOrWhiteSpace(commentId)) return null;
        return _commentAuthorCache.TryGetValue(Key(pageId, commentId), out var info) ? info : null;
    }

    public Dictionary<string, AuthorInfo> BulkGet(string pageId, IEnumerable<string> actorIds)
    {
        var result = new Dictionary<string, AuthorInfo>(StringComparer.OrdinalIgnoreCase);
        foreach (var id in actorIds)
        {
            var info = TryGet(pageId, id);
            if (info != null) result[id] = info;
        }
        return result;
    }

    public int Count => _cache.Count + _commentAuthorCache.Count;
}
