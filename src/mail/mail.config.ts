import { ConfigService } from '@nestjs/config';
import { InMemoryMailTransport, ResendTransport, SmtpTransport, type MailTransport } from '@nestjs/mail';

/** Whether a real email provider is configured. */
export const mailConfigured = (config: ConfigService) =>
  Boolean(config.get<string>('SMTP_URL') || config.get<string>('RESEND_API_KEY'));

/**
 * The transport for the configured provider. Without one, an in-memory
 * transport is registered only so the module can start: nothing is sent
 * through it, because the senders check `mailConfigured()` first.
 */
export function createMailTransport(config: ConfigService): MailTransport {
  const smtp = config.get<string>('SMTP_URL');
  if (smtp) return new SmtpTransport({ url: smtp, pool: true });
  const resend = config.get<string>('RESEND_API_KEY');
  if (resend) return new ResendTransport({ apiKey: resend });
  return new InMemoryMailTransport();
}
