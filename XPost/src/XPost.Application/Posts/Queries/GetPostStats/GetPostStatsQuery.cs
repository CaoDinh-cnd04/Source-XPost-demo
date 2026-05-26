using MediatR;
using XPost.Application.DTOs;
using XPost.Domain.Entities;
using XPost.Domain.Enums;
using XPost.Domain.Interfaces;

namespace XPost.Application.Posts.Queries.GetPostStats;

public class GetPostStatsQuery : IRequest<PostStatsDto>
{
    public string UserId { get; set; } = string.Empty;
}

public class GetPostStatsQueryHandler : IRequestHandler<GetPostStatsQuery, PostStatsDto>
{
    private readonly IUnitOfWork _unitOfWork;

    public GetPostStatsQueryHandler(IUnitOfWork unitOfWork) => _unitOfWork = unitOfWork;

    public async Task<PostStatsDto> Handle(GetPostStatsQuery request, CancellationToken cancellationToken)
    {
        var repo = _unitOfWork.Repository<Post>();
        var uid = request.UserId;

        var now = DateTime.UtcNow;
        var startOfToday = now.Date;
        var startOfWeek = startOfToday.AddDays(-(int)startOfToday.DayOfWeek);
        var startOfMonth = new DateTime(now.Year, now.Month, 1);

        // One query per time bucket — DB does the COUNT, not in-memory
        // Sequential (same DbContext — EF Core DbContext is not thread-safe)
        var totalAll   = await repo.CountAsync(p => p.UserId == uid);
        var totalToday = await repo.CountAsync(p => p.UserId == uid && p.CreatedAt >= startOfToday);
        var totalWeek  = await repo.CountAsync(p => p.UserId == uid && p.CreatedAt >= startOfWeek);
        var totalMonth = await repo.CountAsync(p => p.UserId == uid && p.CreatedAt >= startOfMonth);

        var todayPublished  = await repo.CountAsync(p => p.UserId == uid && p.CreatedAt >= startOfToday && p.Status == (int)PostStatus.Published);
        var todayPending    = await repo.CountAsync(p => p.UserId == uid && p.CreatedAt >= startOfToday && p.Status == (int)PostStatus.Pending);
        var todayFailed     = await repo.CountAsync(p => p.UserId == uid && p.CreatedAt >= startOfToday && p.Status == (int)PostStatus.Failed);

        var weekPublished   = await repo.CountAsync(p => p.UserId == uid && p.CreatedAt >= startOfWeek  && p.Status == (int)PostStatus.Published);
        var weekPending     = await repo.CountAsync(p => p.UserId == uid && p.CreatedAt >= startOfWeek  && p.Status == (int)PostStatus.Pending);
        var weekFailed      = await repo.CountAsync(p => p.UserId == uid && p.CreatedAt >= startOfWeek  && p.Status == (int)PostStatus.Failed);

        var monthPublished  = await repo.CountAsync(p => p.UserId == uid && p.CreatedAt >= startOfMonth && p.Status == (int)PostStatus.Published);
        var monthPending    = await repo.CountAsync(p => p.UserId == uid && p.CreatedAt >= startOfMonth && p.Status == (int)PostStatus.Pending);
        var monthFailed     = await repo.CountAsync(p => p.UserId == uid && p.CreatedAt >= startOfMonth && p.Status == (int)PostStatus.Failed);

        return new PostStatsDto
        {
            TotalAll        = totalAll,
            TotalToday      = totalToday,
            TotalThisWeek   = totalWeek,
            TotalThisMonth  = totalMonth,
            Today     = new StatBreakdown { Published = todayPublished, Pending = todayPending, Failed = todayFailed },
            ThisWeek  = new StatBreakdown { Published = weekPublished,  Pending = weekPending,  Failed = weekFailed  },
            ThisMonth = new StatBreakdown { Published = monthPublished, Pending = monthPending, Failed = monthFailed },
        };
    }
}
