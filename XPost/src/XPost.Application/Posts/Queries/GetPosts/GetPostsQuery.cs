using MediatR;
using System.Linq.Expressions;
using XPost.Application.DTOs;
using XPost.Domain.Entities;
using XPost.Domain.Interfaces;

namespace XPost.Application.Posts.Queries.GetPosts;

public class GetPostsQuery : IRequest<PagedResult<PostDto>>
{
    public string? UserId { get; set; }
    public string? Keyword { get; set; }
    public Guid? CategoryId { get; set; }
    public int? Status { get; set; }
    public int PageIndex { get; set; } = 1;
    public int PageSize { get; set; } = 10;
}

public class GetPostsQueryHandler : IRequestHandler<GetPostsQuery, PagedResult<PostDto>>
{
    private readonly IUnitOfWork _unitOfWork;

    public GetPostsQueryHandler(IUnitOfWork unitOfWork) => _unitOfWork = unitOfWork;

    public async Task<PagedResult<PostDto>> Handle(GetPostsQuery request, CancellationToken cancellationToken)
    {
        var userId = request.UserId ?? "";
        var kw = string.IsNullOrWhiteSpace(request.Keyword) ? null : request.Keyword.ToLower();

        // All filters pushed to DB — no full-table scan
        Expression<Func<Post, bool>> predicate = p =>
            p.UserId == userId &&
            (!request.Status.HasValue || p.Status == request.Status.Value) &&
            (!request.CategoryId.HasValue || p.CategoryId == request.CategoryId.Value) &&
            (kw == null ||
             (p.Title != null && p.Title.ToLower().Contains(kw)) ||
             (p.Content != null && p.Content.ToLower().Contains(kw)));

        var postRepo = _unitOfWork.Repository<Post>();
        var skip = (request.PageIndex - 1) * request.PageSize;

        // Sequential (same DbContext — not thread-safe for parallel)
        var totalCount = await postRepo.CountAsync(predicate);
        var pagedPosts = await postRepo.GetPagedAsync(predicate, skip, request.PageSize);

        var items = new List<PostDto>();
        if (pagedPosts.Count > 0)
        {
            // Batch load related data (2 queries instead of N)
            var pagedPostIds = pagedPosts.Select(p => p.Id).ToList();
            var allTargets = await _unitOfWork.Repository<PostTarget>().GetAsync(t => pagedPostIds.Contains(t.PostId));

            var accountIds = allTargets.Select(t => t.SocialAccountId).Distinct().ToList();
            var accountDict = accountIds.Count == 0
                ? new Dictionary<Guid, SocialAccount>()
                : (await _unitOfWork.Repository<SocialAccount>().GetAsync(a => accountIds.Contains(a.Id)))
                  .ToDictionary(a => a.Id);

            items = pagedPosts.Select(p => new PostDto
            {
                Id = p.Id,
                Title = p.Title,
                Content = p.Content ?? string.Empty,
                Slug = p.Slug,
                Description = p.Description,
                MetaTitle = p.MetaTitle,
                MetaDescription = p.MetaDescription,
                MetaKeywords = p.MetaKeywords,
                FeaturedImageAlt = p.FeaturedImageAlt,
                Tags = p.Tags,
                FeaturedImageUrl = p.FeaturedImageUrl,
                DisplayStartUtc = p.DisplayStartUtc,
                DisplayEndUtc = p.DisplayEndUtc,
                MediaJson = p.MediaJson,
                Status = p.Status,
                PostType = p.PostType,
                CategoryId = p.CategoryId,
                CreatedAtUtc = p.CreatedAt,
                IsFeatured = p.IsFeatured,
                IsPinned = p.IsPinned,
                AllowComment = p.AllowComment,
                Targets = allTargets.Where(t => t.PostId == p.Id).Select(t => new PostTargetDto
                {
                    SocialAccountId = t.SocialAccountId,
                    ScheduledTimeUtc = t.ScheduledTimeUtc,
                    Status = t.Status,
                    Platform = accountDict.TryGetValue(t.SocialAccountId, out var acc) ? acc.Platform : 0,
                    LastError = t.LastError,
                    PublishedUrl = t.PublishedUrl
                }).ToList()
            }).ToList();
        }

        return new PagedResult<PostDto>
        {
            Items = items,
            TotalCount = totalCount,
            TotalPages = (int)Math.Ceiling(totalCount / (double)request.PageSize),
            PageIndex = request.PageIndex,
            PageSize = request.PageSize
        };
    }
}
