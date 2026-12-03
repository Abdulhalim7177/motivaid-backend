import { Body, Controller, Get, Header, HttpCode, Post, Query } from '@nestjs/common';
import { PasswordResetService, Public } from '@nestjs/authentication';
import { Throttle } from '@nestjs/throttler';
import { ApiExcludeController } from '@nestjs/swagger';
import { z } from 'zod';

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const page = (body: string) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer"><title>Reset your MotivAid password</title>
<style>
body{margin:0;font-family:system-ui,-apple-system,sans-serif;background:#F8FAFC;color:#0F172A;display:grid;place-items:center;min-height:100vh}
main{width:min(92vw,400px);background:#fff;border:1px solid #E2E8F0;border-radius:24px;padding:32px;box-shadow:0 8px 24px rgba(15,23,42,.06)}
h1{font-size:22px;margin:0 0 8px}p{color:#64748B;line-height:1.5}
label{display:block;font-size:14px;font-weight:600;margin:16px 0 6px}
input{width:100%;box-sizing:border-box;padding:14px;border:1px solid #E2E8F0;border-radius:14px;font-size:16px}
button{margin-top:24px;width:100%;padding:16px;border:0;border-radius:16px;font-size:16px;font-weight:700;color:#fff;background:linear-gradient(135deg,#D946EF,#A855F7)}
.error{color:#DC2626}
</style></head><body><main>${body}</main></body></html>`;

const form = (token: string, error?: string) =>
  page(`<h1>Choose a new password</h1>
<p>Enter a new password for your MotivAid account. You will be signed out on every device.</p>
${error ? `<p class="error">${escapeHtml(error)}</p>` : ''}
<form method="post" action="/reset-password">
<input type="hidden" name="token" value="${escapeHtml(token)}">
<label for="password">New password</label>
<input id="password" name="password" type="password" minlength="8" maxlength="128" required autocomplete="new-password">
<label for="confirm">Confirm new password</label>
<input id="confirm" name="confirm" type="password" minlength="8" maxlength="128" required autocomplete="new-password">
<button type="submit">Update password</button>
</form>`);

const submitSchema = z.object({
  token: z.string().min(1).max(512),
  password: z.string().max(128),
  confirm: z.string().max(128),
});

/**
 * The page a password reset email links to (PASSWORD_RESET_URL). Reset
 * links are opened in a browser, possibly on a device without the app, and
 * mail scanners follow GET links, so GET only shows the form and the reset
 * happens on POST.
 */
@ApiExcludeController()
@Public()
@Controller('reset-password')
export class ResetPasswordPageController {
  constructor(private readonly passwordReset: PasswordResetService) {}

  @Get()
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  show(@Query('token') token?: string) {
    if (!token) return page('<h1>Invalid link</h1><p>This password reset link is incomplete. Request a new one from the app.</p>');
    return form(token);
  }

  @Post()
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  async submit(@Body() body: unknown) {
    const parsed = submitSchema.safeParse(body);
    if (!parsed.success) return page('<h1>Invalid request</h1><p>Open the link from your email again.</p>');
    const { token, password, confirm } = parsed.data;
    if (password.length < 8) return form(token, 'Password must be at least 8 characters.');
    if (password !== confirm) return form(token, 'The passwords do not match.');
    const result = await this.passwordReset.reset(token, password);
    if (!result) {
      return page('<h1>Link expired</h1><p>This reset link is invalid or has expired. Request a new one from the app.</p>');
    }
    return page('<h1>Password updated</h1><p>You can now sign in to MotivAid with your new password.</p>');
  }
}
