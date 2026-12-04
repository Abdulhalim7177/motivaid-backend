import { Policy } from '@nestjs/authorization';
import type { AuthUser } from '../users/user.types.js';

/** Who may see other midwives' cases: supervisors (their facility) and admins (all). */
@Policy()
export class SupervisorPolicy {
  view(user: AuthUser | null) {
    return user?.role === 'supervisor' || user?.role === 'admin';
  }
}
