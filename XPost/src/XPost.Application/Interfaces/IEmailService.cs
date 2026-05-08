namespace XPost.Application.Interfaces;

public interface IEmailService
{
    Task SendEmailAsync(string toEmail, string subject, string body, bool isHtml = true);
    Task SendEmailWithAttachmentAsync(string toEmail, string subject, string body, byte[] attachment, string attachmentName, string contentType = "application/pdf");
    Task SendEmailTemplateAsync<T>(string toEmail, string subject, string templateName, T model);
}
