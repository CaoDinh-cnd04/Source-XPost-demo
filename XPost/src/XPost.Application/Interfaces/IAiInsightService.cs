namespace XPost.Application.Interfaces;

public interface IAiInsightService
{
    Task<string> GenerateInsightsAsync(string dataContext, string language = "vi");
}
