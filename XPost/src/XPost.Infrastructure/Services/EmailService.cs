using MailKit.Net.Smtp;
using MailKit.Security;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using MimeKit;
using XPost.Application.Interfaces;

namespace XPost.Infrastructure.Services;

public class EmailService : IEmailService
{
    private readonly EmailSettings _emailSettings;
    private readonly ILogger<EmailService> _logger;

    public EmailService(IOptions<EmailSettings> emailSettings, ILogger<EmailService> logger)
    {
        _emailSettings = emailSettings.Value;
        _logger = logger;
    }

    public async Task SendEmailAsync(string toEmail, string subject, string body, bool isHtml = true)
    {
        if (string.IsNullOrEmpty(_emailSettings.SmtpServer))
        {
            _logger.LogWarning("SMTP Server is not configured. Email to {ToEmail} skipped.", toEmail);
            return;
        }

        var email = new MimeMessage();
        email.From.Add(new MailboxAddress(_emailSettings.SenderName, _emailSettings.SenderEmail));
        email.To.Add(MailboxAddress.Parse(toEmail));
        email.Subject = subject;

        var builder = new BodyBuilder();
        if (isHtml) builder.HtmlBody = body;
        else        builder.TextBody = body;
        email.Body = builder.ToMessageBody();

        using var smtp = new SmtpClient();
        try
        {
            await smtp.ConnectAsync(_emailSettings.SmtpServer, _emailSettings.SmtpPort, SecureSocketOptions.StartTls);
            await smtp.AuthenticateAsync(_emailSettings.SmtpUsername, _emailSettings.SmtpPassword);
            await smtp.SendAsync(email);
            await smtp.DisconnectAsync(true);
            _logger.LogInformation("Email sent to {ToEmail}", toEmail);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "SMTP failed sending to {ToEmail} via {Server}:{Port}", toEmail, _emailSettings.SmtpServer, _emailSettings.SmtpPort);
            throw; // rethrow để ExecuteScheduledReportAsync biết là FAILED
        }
    }

    public async Task SendEmailWithAttachmentAsync(string toEmail, string subject, string body, byte[] attachment, string attachmentName, string contentType = "application/pdf")
    {
        if (string.IsNullOrEmpty(_emailSettings.SmtpServer))
        {
            _logger.LogWarning("SMTP Server is not configured. Email to {ToEmail} skipped.", toEmail);
            return;
        }

        var email = new MimeMessage();
        email.From.Add(new MailboxAddress(_emailSettings.SenderName, _emailSettings.SenderEmail));
        email.To.Add(MailboxAddress.Parse(toEmail));
        email.Subject = subject;

        var builder = new BodyBuilder();
        builder.HtmlBody = body;
        builder.Attachments.Add(attachmentName, attachment, MimeKit.ContentType.Parse(contentType));
        email.Body = builder.ToMessageBody();

        using var smtp = new SmtpClient();
        try
        {
            await smtp.ConnectAsync(_emailSettings.SmtpServer, _emailSettings.SmtpPort, SecureSocketOptions.StartTls);
            await smtp.AuthenticateAsync(_emailSettings.SmtpUsername, _emailSettings.SmtpPassword);
            await smtp.SendAsync(email);
            await smtp.DisconnectAsync(true);
            _logger.LogInformation("Email with attachment sent to {ToEmail}", toEmail);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "SMTP failed sending attachment to {ToEmail} via {Server}:{Port}", toEmail, _emailSettings.SmtpServer, _emailSettings.SmtpPort);
            throw; // rethrow để caller biết là FAILED
        }
    }

    public Task SendEmailTemplateAsync<T>(string toEmail, string subject, string templateName, T model)
    {
        // For simplicity, we can implement HTML template rendering here using RazorEngine or simple replacements
        throw new NotImplementedException("Template based email not implemented yet.");
    }
}
