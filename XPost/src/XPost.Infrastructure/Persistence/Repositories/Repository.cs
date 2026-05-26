using Microsoft.EntityFrameworkCore;
using System.Linq.Expressions;
using XPost.Domain.Common;
using XPost.Domain.Interfaces;

namespace XPost.Infrastructure.Persistence.Repositories;

public class Repository<T> : IRepository<T> where T : BaseEntity
{
    protected readonly ApplicationDbContext _context;

    public Repository(ApplicationDbContext context)
    {
        _context = context;
    }

    public async Task<T> AddAsync(T entity)
    {
        await _context.Set<T>().AddAsync(entity);
        return entity;
    }

    public async Task DeleteAsync(T entity)
    {
        _context.Set<T>().Remove(entity);
        await Task.CompletedTask;
    }

    public async Task<IReadOnlyList<T>> GetAllAsync()
    {
        return await _context.Set<T>().ToListAsync();
    }

    public async Task<IReadOnlyList<T>> GetAsync(Expression<Func<T, bool>> predicate)
        => await _context.Set<T>().Where(predicate).ToListAsync();

    public Task<int> CountAsync(Expression<Func<T, bool>> predicate)
        => _context.Set<T>().CountAsync(predicate);

    public async Task<IReadOnlyList<T>> GetPagedAsync(Expression<Func<T, bool>> predicate, int skip, int take)
        => await _context.Set<T>().Where(predicate)
            .OrderByDescending(e => e.CreatedAt)
            .Skip(skip).Take(take)
            .ToListAsync();

    public async Task<T?> GetByIdAsync(Guid id)
    {
        return await _context.Set<T>().FindAsync(id);
    }

    public async Task UpdateAsync(T entity)
    {
        _context.Entry(entity).State = EntityState.Modified;
        await Task.CompletedTask;
    }
}
