using MediatR;
using XPost.Application.DTOs;
using XPost.Domain.Entities;
using XPost.Domain.Interfaces;

namespace XPost.Application.Posts.Queries.GetPostById;

public class GetPostByIdQuery : IRequest<PostDto>
{
    public Guid Id { get; set; }
}

public class GetPostByIdQueryHandler : IRequestHandler<GetPostByIdQuery, PostDto>
{
    private readonly IUnitOfWork _unitOfWork;

    public GetPostByIdQueryHandler(IUnitOfWork unitOfWork)
    {
        _unitOfWork = unitOfWork;
    }

    public async Task<PostDto> Handle(GetPostByIdQuery request, CancellationToken cancellationToken)
    {
        var postRepo = _unitOfWork.Repository<Post>();
        var post = await postRepo.GetByIdAsync(request.Id);

        if (post == null)
            throw new Exception("Post not found");

        var targets = (await _unitOfWork.Repository<PostTarget>().GetAsync(pt => pt.PostId == post.Id)).ToList();
        var accountIds = targets.Select(t => t.SocialAccountId).Distinct().ToList();
        var accountDict = accountIds.Count == 0
            ? new Dictionary<Guid, SocialAccount>()
            : (await _unitOfWork.Repository<SocialAccount>().GetAsync(a => accountIds.Contains(a.Id)))
              .ToDictionary(a => a.Id);

        return new PostDto
        {
            Id = post.Id,
            Title = post.Title,
            Content = post.Content,
            Slug = post.Slug,
            Description = post.Description,
            MetaTitle = post.MetaTitle,
            MetaDescription = post.MetaDescription,
            MetaKeywords = post.MetaKeywords,
            FeaturedImageAlt = post.FeaturedImageAlt,
            Tags = post.Tags,
            FeaturedImageUrl = post.FeaturedImageUrl,
            DisplayStartUtc = post.DisplayStartUtc,
            DisplayEndUtc = post.DisplayEndUtc,
            MediaJson = post.MediaJson,
            Status = post.Status,
            PostType = post.PostType,
            CategoryId = post.CategoryId,
            CreatedAtUtc = post.CreatedAt,
            IsFeatured = post.IsFeatured,
            IsPinned = post.IsPinned,
            AllowComment = post.AllowComment,
            Targets = targets.Select(pt => new PostTargetDto
            {
                SocialAccountId = pt.SocialAccountId,
                ScheduledTimeUtc = pt.ScheduledTimeUtc,
                Status = pt.Status,
                Platform = accountDict.TryGetValue(pt.SocialAccountId, out var acc) ? acc.Platform : 0,
                LastError = pt.LastError,
                PublishedUrl = pt.PublishedUrl
            }).ToList()
        };
    }
}
