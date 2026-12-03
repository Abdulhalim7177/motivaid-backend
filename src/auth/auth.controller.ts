import { BadRequestException, Body, Controller, HttpCode, Post, UnauthorizedException } from '@nestjs/common';
import { PasswordResetService, Public, RefreshTokenError, TokenService } from '@nestjs/authentication';
import { Throttle } from '@nestjs/throttler';
import { ApiAcceptedResponse, ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { CredentialsService, toTokenResponse } from './credentials.service.js';
import {
  forgotPasswordSchema,
  loginSchema,
  refreshSchema,
  registerSchema,
  resetPasswordSchema,
  type ForgotPasswordBody,
  type LoginBody,
  type RefreshBody,
  type RegisterBody,
  type ResetPasswordBody,
} from './auth.schemas.js';

// Tighter limits on credential routes, counted per IP (no user yet).
const AUTH_THROTTLE = { default: { limit: 10, ttl: 60_000 } };

@ApiTags('auth')
@Public()
@Controller('auth')
export class AuthController {
  constructor(
    private readonly credentials: CredentialsService,
    private readonly tokens: TokenService,
    private readonly passwordReset: PasswordResetService,
  ) {}

  @Post('register')
  @Throttle(AUTH_THROTTLE)
  @ApiCreatedResponse({ description: 'Account created; returns the profile and a token pair' })
  register(@Body({ schema: registerSchema }) body: RegisterBody) {
    return this.credentials.register(body);
  }

  @Post('login')
  @HttpCode(200)
  @Throttle(AUTH_THROTTLE)
  @ApiOkResponse({ description: 'Signed in; returns the profile and a token pair' })
  login(@Body({ schema: loginSchema }) body: LoginBody) {
    return this.credentials.login(body);
  }

  @Post('refresh')
  @HttpCode(200)
  @ApiOkResponse({ description: 'A new token pair. The refresh token sent is spent.' })
  async refresh(@Body({ schema: refreshSchema }) body: RefreshBody) {
    try {
      return toTokenResponse(await this.tokens.refresh(body.refresh_token));
    } catch (error) {
      if (error instanceof RefreshTokenError) throw new UnauthorizedException('Invalid refresh token');
      throw error;
    }
  }

  @Post('logout')
  @HttpCode(204)
  @ApiNoContentResponse({ description: 'This device is signed out (same answer for unknown tokens)' })
  async logout(@Body({ schema: refreshSchema }) body: RefreshBody) {
    await this.tokens.revoke(body.refresh_token);
  }

  @Post('forgot-password')
  @HttpCode(202)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiAcceptedResponse({ description: 'Same answer whether or not the address has an account' })
  forgotPassword(@Body({ schema: forgotPasswordSchema }) body: ForgotPasswordBody) {
    this.passwordReset.request(body.email);
    return { message: 'If an account exists for this email, a reset link has been sent.' };
  }

  @Post('reset-password')
  @HttpCode(200)
  @Throttle(AUTH_THROTTLE)
  @ApiOkResponse({ description: 'Password changed; every device is signed out' })
  async resetPassword(@Body({ schema: resetPasswordSchema }) body: ResetPasswordBody) {
    const result = await this.passwordReset.reset(body.token, body.password);
    if (!result) throw new BadRequestException('This reset link is invalid or has expired');
    return { message: 'Password updated. Please sign in again.' };
  }
}
