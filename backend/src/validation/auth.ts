import { z } from 'zod';

export const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),

  email: z.string().trim().toLowerCase().email(),

  password: z.string().min(12).max(128),
});

export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(128),
});

export type LoginInput = z.infer<typeof loginSchema>;

export const googleLoginSchema = z.object({
  idToken: z.string().min(1),
});

export type GoogleLoginInput = z.infer<typeof googleLoginSchema>;

export const googleLinkSchema = z.object({
  idToken: z.string().min(1),
});

export type GoogleLinkInput = z.infer<typeof googleLinkSchema>;

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(100),
});

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

// Request a password-reset verification code.
export const requestPasswordResetSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
});

export type RequestPasswordResetInput = z.infer<
  typeof requestPasswordResetSchema
>;

// Verify the six-digit password-reset code.
export const verifyPasswordResetSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  code: z.string().regex(/^\d{6}$/, 'Verification code must be 6 digits'),
});

export type VerifyPasswordResetInput = z.infer<
  typeof verifyPasswordResetSchema
>;

// Reset the password after verifying the code.
export const resetPasswordSchema = z
  .object({
    email: z.string().trim().toLowerCase().email(),
    code: z.string().regex(/^\d{6}$/, 'Verification code must be 6 digits'),
    password: z.string().min(12).max(128),
    confirmPassword: z.string().min(12).max(128),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

// Change the password for an authenticated user.
export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1).max(128),
    newPassword: z.string().min(12).max(128),
    confirmPassword: z.string().min(12).max(128),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  })
  .refine((data) => data.currentPassword !== data.newPassword, {
    message: 'Your new password must be different from your current password',
    path: ['newPassword'],
  });

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
