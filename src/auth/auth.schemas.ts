import { z } from 'zod';

const email = z
  .string()
  .trim()
  .max(254)
  .transform((value) => value.normalize('NFC').toLowerCase())
  .pipe(z.email());

// Rules apply at sign-up and reset only, so passwords set under older rules still sign in.
const newPassword = z.string().min(8, 'Password must be at least 8 characters').max(128);

export const registerSchema = z.strictObject({
  email,
  password: newPassword,
  full_name: z.string().trim().min(1).max(120),
  phone: z.string().trim().max(40).nullable().optional(),
  professional_role: z.string().trim().max(80).nullable().optional(),
  facility_location: z.string().trim().max(160).nullable().optional(),
});
export type RegisterBody = z.infer<typeof registerSchema>;

export const loginSchema = z.strictObject({
  email,
  password: z.string().min(1).max(4096),
});
export type LoginBody = z.infer<typeof loginSchema>;

export const refreshSchema = z.strictObject({ refresh_token: z.string().min(1).max(512) });
export type RefreshBody = z.infer<typeof refreshSchema>;

export const forgotPasswordSchema = z.strictObject({ email: z.string().trim().max(254) });
export type ForgotPasswordBody = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z.strictObject({
  token: z.string().min(1).max(512),
  password: newPassword,
});
export type ResetPasswordBody = z.infer<typeof resetPasswordSchema>;
