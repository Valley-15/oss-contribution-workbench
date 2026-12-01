import { Router } from 'express';

import {
  getCurrentUser,
  updateCurrentUser,
  changeCurrentUserPassword,
  login,
  googleLogin,
  createGoogleNonce,
  logout,
  register,
  forgotPassword,
  verifyResetCode,
  resetUserPassword,
  createGoogleLinkNonce,
  linkGoogleAccount,
  getGoogleConnection,
  disconnectGoogleAccount,
} from '../controllers/auth.controller.js';

import {
  connectGitLab,
  handleGitLabOAuthCallback,
  getGitLabConnection,
  disconnectGitLab,
} from '../controllers/gitlab-oauth.controller.js';
import {
  connectGitHub,
  handleGitHubOAuthCallback,
  getGitHubConnection,
  disconnectGitHub,
} from '../controllers/github-oauth.controller.js';

import { authenticate } from '../middleware/authenticate.js';
import { validateBody } from '../middleware/validate.js';
import {
  forgotPasswordLimiter,
  verifyResetCodeLimiter,
  resetPasswordLimiter,
} from '../middleware/password-reset-rate-limit.js';
import {
  loginSchema,
  registerSchema,
  googleLoginSchema,
  updateProfileSchema,
  requestPasswordResetSchema,
  verifyPasswordResetSchema,
  resetPasswordSchema,
  changePasswordSchema,
  googleLinkSchema,
} from '../validation/auth.js';

const router = Router();

// Workbench authentication
router.post('/register', validateBody(registerSchema), register);
router.post('/login', validateBody(loginSchema), login);

router.get('/google/nonce', createGoogleNonce);
router.post('/google', validateBody(googleLoginSchema), googleLogin);

// Google account linking
router.get('/google/link/nonce', authenticate, createGoogleLinkNonce);

router.post(
  '/google/link',
  authenticate,
  validateBody(googleLinkSchema),
  linkGoogleAccount,
);

router.get('/google/connection', authenticate, getGoogleConnection);

router.delete('/google', authenticate, disconnectGoogleAccount);

// Password recovery
router.post(
  '/forgot-password',
  forgotPasswordLimiter,
  validateBody(requestPasswordResetSchema),
  forgotPassword,
);

router.post(
  '/verify-reset-code',
  verifyResetCodeLimiter,
  validateBody(verifyPasswordResetSchema),
  verifyResetCode,
);

router.post(
  '/reset-password',
  resetPasswordLimiter,
  validateBody(resetPasswordSchema),
  resetUserPassword,
);

router.get('/me', authenticate, getCurrentUser);
router.patch(
  '/me',
  authenticate,
  validateBody(updateProfileSchema),
  updateCurrentUser,
);
router.post('/logout', authenticate, logout);

router.post(
  '/change-password',
  authenticate,
  validateBody(changePasswordSchema),
  changeCurrentUserPassword,
);

// GitLab OAuth
router.get('/gitlab/connect', authenticate, connectGitLab);
router.get('/gitlab/callback', handleGitLabOAuthCallback);

router.get('/gitlab', authenticate, getGitLabConnection);
router.delete('/gitlab', authenticate, disconnectGitLab);

// Github OAuth
router.get('/github/connect', authenticate, connectGitHub);
router.get('/github/callback', handleGitHubOAuthCallback);
router.get('/github', authenticate, getGitHubConnection);
router.delete('/github', authenticate, disconnectGitHub);

export default router;
