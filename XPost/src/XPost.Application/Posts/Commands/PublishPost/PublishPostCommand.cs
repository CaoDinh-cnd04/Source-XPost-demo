using MediatR;
using Microsoft.Extensions.Logging;
using XPost.Application.Interfaces;
using XPost.Domain.Entities;
using XPost.Domain.Enums;
using XPost.Domain.Interfaces;

namespace XPost.Application.Posts.Commands.PublishPost;

public class PublishPostCommand : IRequest<PublishPostResult>
{
    public Guid PostId { get; set; }
    public List<Guid> SocialAccountIds { get; set; } = new();
    public DateTime? ScheduledTimeUtc { get; set; }
    public string UserId { get; set; } = string.Empty;
}

public class PublishPostResult
{
    public bool Success { get; set; }
    public string Message { get; set; } = string.Empty;
    public int TargetsCreated { get; set; }
    public int PublishedImmediately { get; set; }
    public List<string> Errors { get; set; } = new();
}

public class PublishPostCommandHandler : IRequestHandler<PublishPostCommand, PublishPostResult>
{
    private readonly IUnitOfWork _unitOfWork;
    private readonly IEnumerable<ISocialPublisher> _publishers;
    private readonly ILogger<PublishPostCommandHandler> _logger;

    public PublishPostCommandHandler(
        IUnitOfWork unitOfWork,
        IEnumerable<ISocialPublisher> publishers,
        ILogger<PublishPostCommandHandler> logger)
    {
        _unitOfWork = unitOfWork;
        _publishers = publishers;
        _logger = logger;
    }

    public async Task<PublishPostResult> Handle(PublishPostCommand request, CancellationToken cancellationToken)
    {
        var postRepo    = _unitOfWork.Repository<Post>();
        var accountRepo = _unitOfWork.Repository<SocialAccount>();
        var targetRepo  = _unitOfWork.Repository<PostTarget>();

        var post = await postRepo.GetByIdAsync(request.PostId);
        if (post == null)
            return new PublishPostResult { Success = false, Message = "Bài viết không tồn tại." };
        if (post.UserId != request.UserId)
            return new PublishPostResult { Success = false, Message = "Không có quyền truy cập bài viết này." };
        if (!request.SocialAccountIds.Any())
            return new PublishPostResult { Success = false, Message = "Chưa chọn tài khoản mạng xã hội nào." };

        var accountIds = request.SocialAccountIds;
        var result = new PublishPostResult { Success = true };
        var shouldPublishNow = request.ScheduledTimeUtc == null || request.ScheduledTimeUtc <= DateTime.UtcNow;
        var scheduledTime = request.ScheduledTimeUtc ?? DateTime.UtcNow;

        // Batch load — 2 queries regardless of how many accounts
        var accounts = await accountRepo.GetAsync(a => accountIds.Contains(a.Id) && a.IsActive);
        var accountDict = accounts.ToDictionary(a => a.Id);

        var existingTargets = await targetRepo.GetAsync(t =>
            t.PostId == request.PostId && accountIds.Contains(t.SocialAccountId));
        var existingSet = existingTargets.Select(t => t.SocialAccountId).ToHashSet();

        // Create targets (sequential — uses DbContext)
        var immediateTargets = new List<(PostTarget Target, SocialAccount Account, ISocialPublisher? Publisher)>();

        foreach (var accountId in accountIds)
        {
            if (!accountDict.TryGetValue(accountId, out var account))
            {
                result.Errors.Add($"Tài khoản {accountId} không tồn tại hoặc bị vô hiệu.");
                continue;
            }
            if (existingSet.Contains(accountId))
            {
                result.Errors.Add($"Bài viết đã được gán cho tài khoản \"{account.AccountName}\".");
                continue;
            }

            var target = new PostTarget
            {
                PostId = request.PostId,
                SocialAccountId = accountId,
                Status = (int)PostTargetStatus.Pending,
                ScheduledTimeUtc = scheduledTime,
                CreatedAt = DateTime.UtcNow
            };

            await targetRepo.AddAsync(target);
            result.TargetsCreated++;

            if (shouldPublishNow)
            {
                var publisher = _publishers.FirstOrDefault(p => p.Platform == account.Platform);
                if (publisher == null)
                {
                    target.Status = (int)PostTargetStatus.Failed;
                    target.LastError = "Publisher chưa được hỗ trợ cho nền tảng này.";
                    await targetRepo.UpdateAsync(target);
                    result.Errors.Add($"Nền tảng \"{account.AccountName}\" chưa hỗ trợ đăng tự động.");
                    continue;
                }
                target.Status = (int)PostTargetStatus.Processing;
                target.IsProcessing = true;
                await targetRepo.UpdateAsync(target);
                immediateTargets.Add((target, account, publisher));
            }
        }

        // Persist targets before making external calls
        await _unitOfWork.CompleteAsync();

        if (immediateTargets.Count == 0)
        {
            result.Message = shouldPublishNow
                ? "Không đăng được bài lên bất kỳ nền tảng nào."
                : $"Đã lên lịch {result.TargetsCreated} bài viết cho {scheduledTime:dd/MM/yyyy HH:mm} UTC.";
            result.Success = result.TargetsCreated > 0;
            return result;
        }

        // Publish to all platforms in parallel — external HTTP, no DbContext involved
        var publishResults = await Task.WhenAll(immediateTargets.Select(async item =>
        {
            try
            {
                var pr = await item.Publisher!.PublishAsync(item.Account, post, cancellationToken);
                return (item.Target, item.Account.AccountName, pr.Success, pr.PublishedUrl, pr.PublishedPostId, pr.ErrorMessage);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Publish failed for account {Account}", item.Account.AccountName);
                return (item.Target, item.Account.AccountName, false, (string?)null, (string?)null, ex.Message);
            }
        }));

        // Update targets with results (sequential — uses DbContext)
        foreach (var (target, accountName, success, publishedUrl, publishedPostId, errorMessage) in publishResults)
        {
            target.IsProcessing = false;
            target.ProcessedAtUtc = DateTime.UtcNow;

            if (success)
            {
                target.Status = (int)PostTargetStatus.Published;
                target.PublishedUrl = publishedUrl;
                target.PublishedPostId = publishedPostId;
                result.PublishedImmediately++;
            }
            else
            {
                target.Status = (int)PostTargetStatus.Failed;
                target.LastError = errorMessage;
                target.RetryCount = 1;
                result.Errors.Add($"Lỗi đăng lên \"{accountName}\": {errorMessage}");
            }
            await targetRepo.UpdateAsync(target);
        }

        await _unitOfWork.CompleteAsync();

        result.Message = result.PublishedImmediately > 0
            ? $"Đã đăng thành công lên {result.PublishedImmediately} nền tảng."
            : "Không đăng được bài lên bất kỳ nền tảng nào.";
        result.Success = result.TargetsCreated > 0;
        return result;
    }
}
