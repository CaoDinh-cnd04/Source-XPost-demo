using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using XPost.Application.Interfaces;

namespace XPost.Infrastructure.Services;

public class AiInsightService : IAiInsightService
{
    private readonly HttpClient _http;
    private readonly string _apiKey;
    private readonly string _model;
    private readonly ILogger<AiInsightService> _logger;

    public AiInsightService(IHttpClientFactory httpClientFactory, IConfiguration config, ILogger<AiInsightService> logger)
    {
        _http = httpClientFactory.CreateClient("openai");
        _apiKey = config["OpenRouter:ApiKey"] ?? string.Empty;
        _model = config["OpenRouter:Model"] is { Length: > 0 } m ? m : "meta-llama/llama-3.3-70b-instruct:free";
        _logger = logger;
    }

    public async Task<string> GenerateInsightsAsync(string dataContext, string language = "vi")
    {
        if (string.IsNullOrEmpty(_apiKey))
            return language == "vi"
                ? "Chưa cấu hình OpenRouter API Key. Vui lòng thêm vào appsettings.json."
                : "OpenRouter API Key not configured. Please add it to appsettings.json.";

        var systemPrompt = language == "vi"
            ? "Bạn là chuyên gia phân tích marketing digital. Dựa trên dữ liệu sau, hãy đưa ra 5-7 nhận xét ngắn gọn về hiệu suất, xu hướng và gợi ý cải thiện. Trả lời bằng tiếng Việt, mỗi nhận xét trên một dòng bắt đầu bằng •."
            : "You are a digital marketing analytics expert. Based on the following data, provide 5-7 concise insights about performance, trends and improvement suggestions. Each insight on a new line starting with •.";

        var payload = new
        {
            model = _model,
            messages = new[]
            {
                new { role = "system", content = systemPrompt },
                new { role = "user", content = dataContext }
            },
            max_tokens = 800,
            temperature = 0.7
        };

        using var request = new HttpRequestMessage(HttpMethod.Post, "https://openrouter.ai/api/v1/chat/completions");
        request.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", _apiKey);
        request.Headers.Add("HTTP-Referer", "https://xpost.app");
        request.Headers.Add("X-Title", "XPost");
        request.Content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json");

        var response = await _http.SendAsync(request);

        // Retry 1 lần sau 3s nếu bị rate limit
        if (response.StatusCode == System.Net.HttpStatusCode.TooManyRequests)
        {
            _logger.LogWarning("OpenRouter rate limited, retrying after 3s...");
            await Task.Delay(3000);
            using var retryRequest = new HttpRequestMessage(HttpMethod.Post, "https://openrouter.ai/api/v1/chat/completions");
            retryRequest.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", _apiKey);
            retryRequest.Headers.Add("HTTP-Referer", "https://xpost.app");
            retryRequest.Headers.Add("X-Title", "XPost");
            retryRequest.Content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json");
            response = await _http.SendAsync(retryRequest);
        }

        if (!response.IsSuccessStatusCode)
        {
            var errorBody = await response.Content.ReadAsStringAsync();
            _logger.LogError("OpenRouter API error {StatusCode}: {Body}", response.StatusCode, errorBody);
            return language == "vi"
                ? "Không thể kết nối AI. Model đang bị giới hạn, vui lòng thử lại sau vài giây."
                : "Could not connect to AI. Model is rate-limited, please try again shortly.";
        }

        using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        return doc.RootElement
            .GetProperty("choices")[0]
            .GetProperty("message")
            .GetProperty("content")
            .GetString() ?? string.Empty;
    }
}
