import type { AuthUser } from '../users/user.types.js';

// Tells @nestjs/authentication the user type: @CurrentUser() and AuthenticationContext follow it.
declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    user: AuthUser;
  }
}
