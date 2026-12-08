import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { PasswordHasher, TokenService, type TokenPair } from '@nestjs/authentication';
import { AuditService } from '../audit/audit.service.js';
import { EmailTakenError, UsersRepository } from '../users/users.repository.js';
import { toProfileResponse, type ProfileResponse } from '../users/user.types.js';
import type { LoginBody, RegisterBody } from './auth.schemas.js';

export interface AuthResponse {
  user: ProfileResponse;
  access_token: string;
  refresh_token: string;
  expires_in: number;
}

export interface TokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
}

export const toTokenResponse = (pair: TokenPair): TokenResponse => ({
  access_token: pair.accessToken,
  refresh_token: pair.refreshToken,
  expires_in: pair.expiresIn,
});

@Injectable()
export class CredentialsService {
  constructor(
    private readonly users: UsersRepository,
    private readonly passwordHasher: PasswordHasher,
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
  ) {}

  async register(body: RegisterBody): Promise<AuthResponse> {
    let user;
    try {
      user = await this.users.create({
        email: body.email,
        passwordHash: await this.passwordHasher.hash(body.password),
        fullName: body.full_name,
        phone: body.phone ?? null,
        professionalRole: body.professional_role ?? null,
        facilityLocation: body.facility_location ?? null,
      });
    } catch (error) {
      if (error instanceof EmailTakenError) throw new ConflictException('An account with this email already exists');
      throw error;
    }
    const [, pair] = await Promise.all([
      this.audit.log(user.id, 'auth.register'),
      this.tokens.issue(user.id, { method: 'password' }) as Promise<TokenPair>,
    ]);
    return { user: toProfileResponse(user), ...toTokenResponse(pair) };
  }

  async login(body: LoginBody): Promise<AuthResponse> {
    const found = await this.users.findCredentials(body.email);
    // verify() checks a dummy hash when there is no account, so timing doesn't reveal which emails exist.
    const valid = await this.passwordHasher.verify(body.password, found?.passwordHash);
    if (!valid || !found) throw new UnauthorizedException('Invalid email or password');

    if (this.passwordHasher.needsRehash(found.passwordHash)) {
      await this.users.updatePasswordHash(found.user.id, await this.passwordHasher.hash(body.password));
    }
    const [, , pair] = await Promise.all([
      this.users.touchLastLogin(found.user.id),
      this.audit.log(found.user.id, 'auth.login'),
      this.tokens.issue(found.user.id, { method: 'password' }) as Promise<TokenPair>,
    ]);
    return { user: toProfileResponse(found.user), ...toTokenResponse(pair) };
  }
}
