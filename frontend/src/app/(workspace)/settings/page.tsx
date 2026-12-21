'use client';

import Image from 'next/image';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

import {
  AlertCircle,
  ArrowUpRight,
  CalendarDays,
  CheckCircle2,
  CircleHelp,
  GitBranch,
  LoaderCircle,
  LogOut,
  Mail,
  Plug,
  Pencil,
  Save,
  X,
  RefreshCw,
  ShieldCheck,
  Unplug,
  Info,
  UserRound,
} from 'lucide-react';

import {
  API_BASE_URL,
  apiDelete,
  apiGet,
  apiPost,
  apiPatch,
  ApiError,
  ApiConnectionError,
} from '@/lib/api';
import {
  renderGoogleIdentityButton,
  type GoogleCredentialResponse,
} from '@/lib/google-identity';
import {
  ANALYTICS_PREFERENCES_OPEN_EVENT,
  trackEvent,
} from '@/lib/analytics/client';
import { resetAnalyticsIdentity } from '@/lib/analytics/client';
// Use the same parchment artwork throughout the Settings page.
// This matches the nested cards in the Issues page.
const parchmentStyle = {
  backgroundImage: "url('/artwork/parchment-light.png')",
  backgroundSize: 'cover',
  backgroundPosition: 'center',
};

type User = {
  id: string;
  name: string;
  email: string;
  createdAt: string;
};

type GitLabConnection = {
  gitlabUserId: string;
  username: string;
  scopes: string[];
  createdAt: string;
  updatedAt: string;
};

type GitLabConnectionResponse = {
  connected: boolean;
  connection: GitLabConnection | null;
};

type GitHubConnection = {
  githubUserId: string;
  username: string;
  scopes: string[];
  tokenExpiresAt: string | null;
  createdAt: string;
  updatedAt: string;
};

type GitHubConnectionResponse = {
  connected: boolean;
  connection: GitHubConnection | null;
};

type CurrentUserResponse = {
  user: User;
};

type GoogleConnectionResponse = {
  connected: boolean;
  hasPassword: boolean;
};

function formatDate(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return 'Unavailable';
  }

  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

function getInitials(name: string): string {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();

  return initials || 'U';
}

function getErrorMessage(error: unknown): string {
  if (error instanceof ApiConnectionError) {
    return "We couldn't connect to your workspace. Please try again.";
  }

  if (error instanceof ApiError) {
    return error.message;
  }

  return 'Something went wrong. Please try again.';
}

function PasswordVisibilityIcon({ visible }: { visible: boolean }) {
  return visible ? (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      className="h-5 w-5"
    >
      <path d="M3 3l18 18M10.6 10.6a2 2 0 002.8 2.8" strokeLinecap="round" />
      <path
        d="M9.9 5.2A10.8 10.8 0 0112 5c5.2 0 8.7 4.5 9.5 6.5a10.8 10.8 0 01-3.1 4.2M6.2 6.2A13 13 0 002.5 11.5c.8 2 4.3 6.5 9.5 6.5 1 0 2-.2 2.9-.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  ) : (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      className="h-5 w-5"
    >
      <path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="2.5" />
    </svg>
  );
}

const sectionLinks = [
  { label: 'Profile', href: '#profile', icon: UserRound },
  { label: 'Connected accounts', href: '#connections', icon: Plug },
  { label: 'Security', href: '#security', icon: ShieldCheck },
  { label: 'Privacy & Analytics', href: '#privacy', icon: ShieldCheck },
  { label: 'About', href: '#about', icon: CircleHelp },
];

export default function SettingsPage() {
  const router = useRouter();

  const [user, setUser] = useState<User | null>(null);

  const [isEditingName, setIsEditingName] = useState(false);
  const [editedName, setEditedName] = useState('');
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  const [gitlab, setGitlab] = useState<GitLabConnectionResponse | null>(null);
  const [github, setGithub] = useState<GitHubConnectionResponse | null>(null);

  const [isDisconnectingGitHub, setIsDisconnectingGitHub] = useState(false);

  const [
    showDisconnectGitHubConfirmation,
    setShowDisconnectGitHubConfirmation,
  ] = useState(false);

  const [githubError, setGithubError] = useState('');
  const [githubSuccess, setGithubSuccess] = useState('');

  const [google, setGoogle] = useState<GoogleConnectionResponse | null>(null);

  const googleButtonRef = useRef<HTMLDivElement>(null);

  const [googleReady, setGoogleReady] = useState(false);
  const [isConnectingGoogle, setIsConnectingGoogle] = useState(false);
  const [
    showDisconnectGoogleConfirmation,
    setShowDisconnectGoogleConfirmation,
  ] = useState(false);

  const [isDisconnectingGoogle, setIsDisconnectingGoogle] = useState(false);

  const [googleError, setGoogleError] = useState('');
  const [googleSuccess, setGoogleSuccess] = useState('');

  const [isLoading, setIsLoading] = useState(true);
  const [retryCount, setRetryCount] = useState(0);

  const [isDisconnecting, setIsDisconnecting] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);

  const [isChangingPassword, setIsChangingPassword] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmNewPassword, setShowConfirmNewPassword] = useState(false);

  const [pageError, setPageError] = useState('');

  const [profileError, setProfileError] = useState('');
  const [gitlabError, setGitlabError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [signOutError, setSignOutError] = useState('');

  const [profileSuccess, setProfileSuccess] = useState('');
  const [gitlabSuccess, setGitlabSuccess] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState('');

  const [showDisconnectConfirmation, setShowDisconnectConfirmation] =
    useState(false);

  // Load account information and GitLab connection.
  // The active flag prevents updates after unmounting.
  useEffect(() => {
    let active = true;

    async function fetchSettings() {
      try {
        const [userResponse, gitlabResponse, githubResponse, googleResponse] =
          await Promise.all([
            apiGet<CurrentUserResponse>('/auth/me'),
            apiGet<GitLabConnectionResponse>('/auth/gitlab'),
            apiGet<GitHubConnectionResponse>('/auth/github'),
            apiGet<GoogleConnectionResponse>('/auth/google/connection'),
          ]);

        if (!active) return;

        setUser(userResponse.user);
        setEditedName(userResponse.user.name);
        setGitlab(gitlabResponse);
        setGithub(githubResponse);

        // Handle GitHub and GitLab OAuth callback results.
        const parameters = new URLSearchParams(window.location.search);
        const githubResult = parameters.get('github');
        const gitlabResult = parameters.get('gitlab');

        // Handle GitHub callback.
        switch (githubResult) {
          case 'connected':
            trackEvent('provider_connected', {
              provider: 'github',
            });

            setGithubSuccess(
              'Your GitHub account has been connected successfully.',
            );
            break;

          case 'denied':
          case 'invalid':
          case 'expired':
          case 'already_linked':
            trackEvent('provider_connection_failed', {
              provider: 'github',
            });

            if (githubResult === 'denied') {
              setGithubError('GitHub authorization was cancelled.');
            } else if (githubResult === 'invalid') {
              setGithubError(
                'GitHub authorization could not be verified. Please try again.',
              );
            } else if (githubResult === 'expired') {
              setGithubError(
                'Your GitHub authorization session expired. Please connect again.',
              );
            } else {
              setGithubError(
                'This GitHub account is already connected to another Workbench account.',
              );
            }
            break;

          default:
            break;
        }

        // Handle GitLab callback.
        switch (gitlabResult) {
          case 'connected':
            trackEvent('provider_connected', {
              provider: 'gitlab',
            });

            setGitlabSuccess(
              'Your GitLab account has been connected successfully.',
            );
            break;

          case 'denied':
          case 'invalid':
          case 'expired':
          case 'already_linked':
            trackEvent('provider_connection_failed', {
              provider: 'gitlab',
            });

            if (gitlabResult === 'denied') {
              setGitlabError('GitLab authorization was cancelled.');
            } else if (gitlabResult === 'invalid') {
              setGitlabError(
                'GitLab authorization could not be verified. Please try again.',
              );
            } else if (gitlabResult === 'expired') {
              setGitlabError(
                'Your GitLab authorization session expired. Please connect again.',
              );
            } else {
              setGitlabError(
                'This GitLab account is already connected to another Workbench account.',
              );
            }
            break;

          default:
            break;
        }

        // Remove both OAuth callback parameters from the address bar.
        if (githubResult || gitlabResult) {
          parameters.delete('github');
          parameters.delete('gitlab');

          const remainingQuery = parameters.toString();
          const cleanUrl =
            window.location.pathname +
            (remainingQuery ? `?${remainingQuery}` : '') +
            window.location.hash;

          window.history.replaceState(window.history.state, '', cleanUrl);
        }

        setGoogle(googleResponse);
        setPageError('');
      } catch (error) {
        if (!active) return;

        if (error instanceof ApiError && error.status === 401) {
          router.replace('/login');
          return;
        }

        setPageError(getErrorMessage(error));
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }

    void fetchSettings();

    return () => {
      active = false;
    };
  }, [retryCount, router]);

  // Retry loading settings.
  function handleRetry() {
    setPageError('');
    setIsLoading(true);
    setRetryCount((count) => count + 1);
  }

  // Handle the Google credential returned during account linking.
  const handleGoogleLinkCredential = useCallback(
    async (response: GoogleCredentialResponse) => {
      setIsConnectingGoogle(true);
      setGoogleError('');
      setGoogleSuccess('');

      try {
        await apiPost('/auth/google/link', {
          idToken: response.credential,
        });

        setGoogle((current) => ({
          connected: true,
          hasPassword: current?.hasPassword ?? false,
        }));

        setGoogleSuccess(
          'Your Google account has been connected successfully.',
        );
      } catch (error) {
        setGoogleError(getErrorMessage(error));
      } finally {
        setIsConnectingGoogle(false);
      }
    },
    [],
  );

  // Prepare Google's official account-linking button.
  useEffect(() => {
    if (!google || google.connected || !googleButtonRef.current) {
      return;
    }

    let cancelled = false;

    async function prepareGoogleButton() {
      try {
        const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;

        if (!clientId) {
          throw new Error('Google client ID is not configured.');
        }

        const { nonce } = await apiGet<{ nonce: string }>(
          '/auth/google/link/nonce',
        );

        if (cancelled || !googleButtonRef.current) {
          return;
        }

        await renderGoogleIdentityButton(googleButtonRef.current, {
          clientId,
          nonce,
          callback: handleGoogleLinkCredential,
        });

        if (!cancelled) {
          setGoogleReady(true);
        }
      } catch {
        if (!cancelled) {
          setGoogleError(
            'Google sign-in could not be loaded. Please refresh the page and try again.',
          );
        }
      }
    }

    void prepareGoogleButton();

    return () => {
      cancelled = true;
    };
  }, [google, handleGoogleLinkCredential]);

  // Save the updated profile name.
  async function handleSaveProfile() {
    const trimmedName = editedName.trim();

    if (trimmedName.length < 2) {
      setProfileError('Your name must contain at least 2 characters.');
      return;
    }

    if (trimmedName.length > 100) {
      setProfileError('Your name cannot exceed 100 characters.');
      return;
    }

    setIsSavingProfile(true);
    setProfileError('');
    setProfileSuccess('');

    try {
      const response = await apiPatch<CurrentUserResponse>('/auth/me', {
        name: trimmedName,
      });

      setUser(response.user);
      setEditedName(response.user.name);
      setIsEditingName(false);

      setProfileSuccess('Your profile has been updated successfully.');
    } catch (error) {
      setProfileError(getErrorMessage(error));
    } finally {
      setIsSavingProfile(false);
    }
  }

  // Cancel profile editing.
  function handleCancelProfileEdit() {
    if (!user) return;

    setEditedName(user.name);
    setIsEditingName(false);
    setProfileError('');
    setProfileSuccess('');
  }

  // Start GitLab OAuth authorization.
  function handleGitLabConnect() {
    // A full-page redirect is required to start the GitLab OAuth flow.
    // This URL points to our backend, not an internal Next.js page.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign(
      `${API_BASE_URL.replace(/\/$/, '')}/auth/gitlab/connect`,
    );
  }

  // Start GitHub OAuth authorization.
  function handleGitHubConnect() {
    // A full-page redirect is required to start the GitHub OAuth flow.
    // This URL points to our backend, not an internal Next.js page.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign(
      `${API_BASE_URL.replace(/\/$/, '')}/auth/github/connect`,
    );
  }

  // Disconnect the user's GitLab account.
  async function handleGitLabDisconnect() {
    setIsDisconnecting(true);
    setGitlabError('');
    setGitlabSuccess('');

    try {
      await apiDelete('/auth/gitlab');

      setGitlab({
        connected: false,
        connection: null,
      });

      setShowDisconnectConfirmation(false);

      setGitlabSuccess('Your GitLab account has been disconnected.');
    } catch (error) {
      setGitlabError(getErrorMessage(error));
    } finally {
      setIsDisconnecting(false);
    }
  }

  // Disconnect the user's GitHub account.
  async function handleGitHubDisconnect() {
    setIsDisconnectingGitHub(true);
    setGithubError('');
    setGithubSuccess('');

    try {
      await apiDelete('/auth/github');

      setGithub({
        connected: false,
        connection: null,
      });

      setShowDisconnectGitHubConfirmation(false);

      setGithubSuccess('Your GitHub account has been disconnected.');
    } catch (error) {
      setGithubError(getErrorMessage(error));
    } finally {
      setIsDisconnectingGitHub(false);
    }
  }

  // Disconnect the linked Google account.
  async function handleGoogleDisconnect() {
    setIsDisconnectingGoogle(true);
    setGoogleError('');
    setGoogleSuccess('');

    try {
      await apiDelete('/auth/google');

      setGoogle((current) => ({
        connected: false,
        hasPassword: current?.hasPassword ?? false,
      }));

      setShowDisconnectGoogleConfirmation(false);

      setGoogleSuccess('Your Google account has been disconnected.');
    } catch (error) {
      setGoogleError(getErrorMessage(error));
    } finally {
      setIsDisconnectingGoogle(false);
    }
  }

  // Destroy the current authenticated session.
  async function handleSignOut() {
    setIsSigningOut(true);
    setSignOutError('');

    try {
      await apiPost('/auth/logout', {});

      resetAnalyticsIdentity();
      window.location.replace('/login');
    } catch (error) {
      setSignOutError(getErrorMessage(error));
      setIsSigningOut(false);
    }
  }

  // Change the authenticated user's password.
  async function handleChangePassword(
    event: React.SubmitEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    setPasswordError('');
    setPasswordSuccess('');

    if (newPassword !== confirmNewPassword) {
      setPasswordError('Your new passwords do not match.');
      return;
    }

    if (currentPassword === newPassword) {
      setPasswordError(
        'Your new password must be different from your current password.',
      );
      return;
    }

    if (newPassword.length < 12 || newPassword.length > 128) {
      setPasswordError(
        'Your new password must contain between 12 and 128 characters.',
      );
      return;
    }

    setIsChangingPassword(true);

    try {
      await apiPost('/auth/change-password', {
        currentPassword,
        newPassword,
        confirmPassword: confirmNewPassword,
      });

      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');

      setPasswordError('');

      setPasswordSuccess(
        'Your password has been changed successfully. Redirecting you to sign in...',
      );

      window.setTimeout(() => {
        resetAnalyticsIdentity();
        router.replace('/login');
        router.refresh();
      }, 1500);
    } catch (error) {
      setPasswordError(getErrorMessage(error));
    } finally {
      setIsChangingPassword(false);
    }
  }

  const connected = gitlab?.connected ?? false;

  return (
    <div className="mx-auto max-w-[1200px] px-6 py-9 md:px-10 md:py-11">
      {/* PAGE HEADING */}
      <header className="mb-8">
        <p className="font-serif text-xs font-medium uppercase tracking-[0.13em] text-muted">
          Workspace
        </p>

        <h1 className="mt-3 font-serif text-4xl font-semibold tracking-tight text-[#493321]">
          Settings
        </h1>

        <p className="mt-2 max-w-lg font-serif text-sm leading-6 text-muted">
          Manage your account, connected platforms and security.
        </p>
      </header>

      {/* SETTINGS NAVIGATION */}
      <nav
        aria-label="Settings sections"
        className="mb-9 flex flex-wrap gap-2 border-b border-[#b99a70]/70 pb-4"
      >
        {sectionLinks.map((item) => {
          const Icon = item.icon;

          return (
            <a
              key={item.href}
              href={item.href}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[#c9ad7d]/80 px-3 py-2 font-serif text-sm font-semibold text-[#493321] shadow-sm transition-all hover:border-[#9b7b45] hover:shadow-md"
              style={parchmentStyle}
            >
              <Icon size={16} className="text-[#80602d]" />
              {item.label}
            </a>
          );
        })}
      </nav>

      {/* LOADING STATE */}
      {isLoading && (
        <div
          className="flex min-h-[260px] flex-col items-center justify-center gap-3 rounded-xl border border-[#c49b5e] p-8 shadow-sm"
          style={parchmentStyle}
        >
          <LoaderCircle size={28} className="animate-spin text-[#657044]" />

          <p className="font-serif text-base italic text-muted">
            Loading your workspace settings...
          </p>
        </div>
      )}

      {/* PAGE ERROR */}
      {!isLoading && pageError && (
        <div
          className="flex flex-col items-start gap-4 rounded-xl border border-[#c49b5e] p-7 shadow-sm md:p-9"
          style={parchmentStyle}
        >
          <div className="flex items-center gap-2 font-serif text-xl font-semibold text-[#493321]">
            <AlertCircle size={20} />
            Unable to load settings
          </div>

          <p className="max-w-xl text-sm leading-relaxed text-muted">
            {pageError}
          </p>

          <button
            type="button"
            onClick={handleRetry}
            className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-[#9b7b45] bg-[#52613a] px-5 font-serif text-sm font-semibold text-white transition-colors hover:bg-[#43502f]"
          >
            <RefreshCw size={15} />
            Try again
          </button>
        </div>
      )}

      {/* SETTINGS CONTENT */}
      {!isLoading && !pageError && user && (
        <div className="space-y-7">
          {/* ================================= */}
          {/* PROFILE */}
          {/* ================================= */}

          <section
            id="profile"
            className="scroll-mt-6 rounded-xl border border-[#c49b5e] p-5 shadow-[0_2px_7px_rgba(81,51,21,0.09)] md:p-6"
            style={parchmentStyle}
          >
            <div className="mb-6">
              <div className="flex items-center gap-2">
                <UserRound size={20} className="text-[#80602d]" />

                <h2 className="font-serif text-xl font-semibold text-[#493321]">
                  Profile
                </h2>
              </div>

              <p className="mt-2 font-serif text-sm leading-6 text-muted">
                Your personal information and Workbench account details.
              </p>
            </div>

            {/* USER IDENTITY */}
            <div className="flex flex-col gap-5 border-b border-[#c9ad7d]/80 pb-6 sm:flex-row sm:items-center">
              <div className="flex h-[68px] w-[68px] shrink-0 items-center justify-center rounded-full bg-[#657044] font-serif text-2xl font-bold text-[#fff5e3] shadow-[0_2px_5px_rgba(65,45,20,0.18)]">
                {getInitials(user.name)}
              </div>

              <div className="min-w-0">
                <h3 className="font-serif text-xl font-bold text-[#493321]">
                  {user.name}
                </h3>

                <p className="mt-1 font-serif text-sm text-muted">
                  Personal Workbench account
                </p>
              </div>

              <div className="sm:ml-auto">
                <span className="inline-flex items-center gap-2 rounded-full border border-[#8c9560] bg-[#e5e8d3]/85 px-3 py-1.5 text-xs font-semibold text-[#52613a]">
                  <CheckCircle2 size={14} />
                  Active account
                </span>
              </div>
            </div>

            {/* PROFILE INFORMATION */}
            <div className="grid gap-3 pt-5 sm:grid-cols-2">
              {/* FULL NAME */}
              <div
                className="rounded-lg border border-[#c9ad7d]/80 p-4 shadow-[0_1px_3px_rgba(81,51,21,0.06)]"
                style={parchmentStyle}
              >
                <div className="flex items-center gap-2 text-muted">
                  <UserRound size={16} />

                  <span className="font-serif text-xs font-semibold uppercase tracking-wider">
                    Full name
                  </span>
                </div>

                {isEditingName ? (
                  <div className="mt-3 space-y-3">
                    <input
                      type="text"
                      name="workbench-profile-name"
                      autoComplete="off"
                      value={editedName}
                      onChange={(event) => setEditedName(event.target.value)}
                      maxLength={100}
                      autoFocus
                      disabled={isSavingProfile}
                      className="min-h-10 w-full rounded-lg border border-[#b99a70] bg-[#fff5e3]/80 px-3 font-serif text-base text-[#493321] outline-none transition-colors focus:border-[#68734d] focus:ring-2 focus:ring-[#68734d]/20 disabled:opacity-60"
                      aria-label="Full name"
                    />

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void handleSaveProfile()}
                        disabled={
                          isSavingProfile || editedName.trim() === user.name
                        }
                        className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-[#68734d] bg-[#52613a] px-3 font-serif text-xs font-semibold text-white transition-colors hover:bg-[#43502f] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {isSavingProfile ? (
                          <LoaderCircle size={14} className="animate-spin" />
                        ) : (
                          <Save size={14} />
                        )}

                        {isSavingProfile ? 'Saving...' : 'Save changes'}
                      </button>

                      <button
                        type="button"
                        onClick={handleCancelProfileEdit}
                        disabled={isSavingProfile}
                        className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-[#c9ad7d] px-3 font-serif text-xs font-semibold text-[#493321] transition-colors hover:bg-[#f1dfbd]/70 disabled:opacity-50"
                      >
                        <X size={14} />
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                    <p className="break-words font-serif text-base font-semibold text-[#493321]">
                      {user.name}
                    </p>

                    <button
                      type="button"
                      onClick={() => {
                        setEditedName(user.name);
                        setIsEditingName(true);
                        setProfileError('');
                        setProfileSuccess('');
                      }}
                      className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-md border border-[#c9ad7d] px-2.5 font-serif text-xs font-semibold text-[#493321] transition-colors hover:bg-[#f1dfbd]/70"
                    >
                      <Pencil size={13} />
                      Edit
                    </button>
                  </div>
                )}

                {profileError && (
                  <div
                    role="alert"
                    className="mt-3 flex items-start gap-2 rounded-lg border border-[#b77b60] bg-[#f4dfd3]/85 p-3 font-serif text-sm text-[#8b4937]"
                  >
                    <AlertCircle size={17} className="mt-0.5 shrink-0" />
                    <p>{profileError}</p>
                  </div>
                )}

                {profileSuccess && (
                  <div
                    role="status"
                    className="mt-3 flex items-start gap-2 rounded-lg border border-[#8c9560] bg-[#e5e8d3]/85 p-3 font-serif text-sm text-[#52613a]"
                  >
                    <CheckCircle2 size={17} className="mt-0.5 shrink-0" />
                    <p>{profileSuccess}</p>
                    <button
                      type="button"
                      onClick={() => setProfileSuccess('')}
                      aria-label="Dismiss profile success message"
                      className="ml-auto flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-[#52613a]/10"
                    >
                      <X size={16} />
                    </button>
                  </div>
                )}
              </div>

              {/* EMAIL ADDRESS */}
              <div
                className="rounded-lg border border-[#c9ad7d]/80 p-4 shadow-[0_1px_3px_rgba(81,51,21,0.06)]"
                style={parchmentStyle}
              >
                <div className="flex items-center gap-2 text-muted">
                  <Mail size={16} />

                  <span className="font-serif text-xs font-semibold uppercase tracking-wider">
                    Email address
                  </span>
                </div>

                <p className="mt-3 break-all font-serif text-base font-semibold text-[#493321]">
                  {user.email}
                </p>
              </div>

              {/* MEMBER SINCE */}
              <div
                className="rounded-lg border border-[#c9ad7d]/80 p-4 shadow-[0_1px_3px_rgba(81,51,21,0.06)] sm:col-span-2"
                style={parchmentStyle}
              >
                <div className="flex items-center gap-2 text-muted">
                  <CalendarDays size={16} />

                  <span className="font-serif text-xs font-semibold uppercase tracking-wider">
                    Member since
                  </span>
                </div>

                <p className="mt-3 font-serif text-base font-semibold text-[#493321]">
                  {formatDate(user.createdAt)}
                </p>
              </div>
            </div>

            <p className="mt-5 font-serif text-xs leading-relaxed text-muted">
              You can update your name at any time. Your email address remains
              read-only to protect your account.
            </p>
          </section>

          {/* ================================= */}
          {/* CONNECTED ACCOUNTS */}
          {/* ================================= */}

          <section
            id="connections"
            className="scroll-mt-6 rounded-xl border border-[#c49b5e] p-5 shadow-[0_2px_7px_rgba(81,51,21,0.09)] md:p-6"
            style={parchmentStyle}
          >
            <div className="mb-6">
              <div className="flex items-center gap-2">
                <Plug size={20} className="text-[#80602d]" />

                <h2 className="font-serif text-xl font-semibold text-[#493321]">
                  Connected accounts
                </h2>
              </div>

              <p className="mt-2 font-serif text-sm leading-6 text-muted">
                Manage the external platforms used by your contribution
                workspace.
              </p>
            </div>

            <div className="space-y-3">
              {/* GITHUB */}
              <div
                className="rounded-lg border border-[#c9ad7d]/80 p-4 shadow-[0_1px_3px_rgba(81,51,21,0.06)] md:p-5"
                style={parchmentStyle}
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-[#c9ad7d]/80 bg-[#fffaf0]/60">
                    <Image
                      src="/icons/github.png"
                      alt="GitHub logo"
                      width={30}
                      height={30}
                      className="h-[30px] w-[30px] object-contain"
                    />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-serif text-lg font-bold text-[#493321]">
                        GitHub
                      </h3>

                      <span className="rounded-full border border-[#c9ad7d] bg-[#f1dfbd]/70 px-2.5 py-1 font-serif text-xs text-muted">
                        OAuth 2.0
                      </span>
                    </div>

                    <p className="mt-2 font-serif text-sm leading-6 text-muted">
                      Connect your GitHub account to authorize Workbench to
                      access your GitHub contributions and account information.
                    </p>

                    {github?.connected && github.connection && (
                      <div
                        className="mt-4 rounded-lg border border-[#c9ad7d]/80 p-3 shadow-[0_1px_3px_rgba(81,51,21,0.06)]"
                        style={parchmentStyle}
                      >
                        <p className="font-serif text-xs font-semibold uppercase tracking-wider text-muted">
                          Connected account
                        </p>

                        <p className="mt-2 font-serif text-base font-bold text-[#493321]">
                          @{github.connection.username}
                        </p>

                        <p className="mt-1 font-serif text-xs text-muted">
                          Connected on {formatDate(github.connection.createdAt)}
                        </p>

                        {github.connection.tokenExpiresAt && (
                          <p className="mt-1 font-serif text-xs text-muted">
                            Access token expires on{' '}
                            {formatDate(github.connection.tokenExpiresAt)}
                          </p>
                        )}

                        {github.connection.scopes.length > 0 && (
                          <div className="mt-3">
                            <p className="font-serif text-xs font-semibold text-muted">
                              Granted permissions
                            </p>

                            <div className="mt-2 flex flex-wrap gap-2">
                              {github.connection.scopes.map((scope) => {
                                const descriptions: Record<string, string> = {
                                  'read:user':
                                    'Allows Workbench to read your basic GitHub profile information.',
                                };

                                return (
                                  <span
                                    key={scope}
                                    className="inline-flex items-center gap-1.5 rounded-md border border-[#c9ad7d] bg-[#fffaf0]/65 px-2 py-1 font-serif text-xs text-[#493321]"
                                  >
                                    {scope}

                                    <span
                                      role="img"
                                      aria-label={
                                        descriptions[scope] ??
                                        `Information about ${scope}`
                                      }
                                      title={
                                        descriptions[scope] ??
                                        `GitHub permission: ${scope}`
                                      }
                                      tabIndex={0}
                                      className="inline-flex cursor-help items-center text-[#80602d] outline-none focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-[#80602d]/50"
                                    >
                                      <Info size={13} />
                                    </span>
                                  </span>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="shrink-0 sm:pt-1">
                    {github?.connected ? (
                      <span className="inline-flex items-center gap-2 rounded-full border border-[#8c9560] bg-[#e5e8d3]/85 px-3 py-1.5 text-xs font-semibold text-[#52613a]">
                        <CheckCircle2 size={14} />
                        Connected
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-2 rounded-full border border-[#c9ad7d] bg-[#f1dfbd]/70 px-3 py-1.5 font-serif text-xs font-semibold text-muted">
                        Not connected
                      </span>
                    )}
                  </div>
                </div>

                {githubError && (
                  <div
                    role="alert"
                    className="mt-4 flex items-start gap-2 rounded-lg border border-[#b77b60] bg-[#f4dfd3]/85 p-3 font-serif text-sm text-[#8b4937]"
                  >
                    <AlertCircle size={17} className="mt-0.5 shrink-0" />
                    <p>{githubError}</p>
                  </div>
                )}

                {githubSuccess && (
                  <div
                    role="status"
                    className="mt-4 flex items-start gap-2 rounded-lg border border-[#8c9560] bg-[#e5e8d3]/85 p-3 font-serif text-sm text-[#52613a]"
                  >
                    <CheckCircle2 size={17} className="mt-0.5 shrink-0" />
                    <p className="min-w-0 flex-1">{githubSuccess}</p>

                    <button
                      type="button"
                      onClick={() => setGithubSuccess('')}
                      aria-label="Dismiss GitHub success message"
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-[#52613a]/10"
                    >
                      <X size={16} />
                    </button>
                  </div>
                )}

                <div className="mt-5 flex flex-col gap-3 border-t border-[#c9ad7d]/80 pt-4 sm:flex-row sm:items-center sm:justify-between">
                  <p className="max-w-md font-serif text-xs leading-relaxed text-muted">
                    {github?.connected
                      ? 'Your GitHub account is linked to this Workbench account.'
                      : 'Connect your GitHub account to enable authenticated GitHub integration.'}
                  </p>

                  {github?.connected ? (
                    <button
                      type="button"
                      onClick={() => {
                        setGithubError('');
                        setGithubSuccess('');
                        setShowDisconnectGitHubConfirmation(true);
                      }}
                      className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-[#b77b60] bg-[#f4dfd3]/80 px-4 font-serif text-sm font-semibold text-[#8b4937] transition-colors hover:bg-[#efd2bf]"
                    >
                      <Unplug size={16} />
                      Disconnect
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleGitHubConnect}
                      className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-[#9b7b45] bg-[#52613a] px-4 font-serif text-sm font-semibold text-white transition-colors hover:bg-[#43502f]"
                    >
                      Connect GitHub
                      <ArrowUpRight size={15} />
                    </button>
                  )}
                </div>

                {showDisconnectGitHubConfirmation && (
                  <div className="mt-4 rounded-lg border border-[#b77b60] bg-[#f4dfd3]/85 p-4">
                    <p className="font-serif font-bold text-[#793e2d]">
                      Disconnect your GitHub account?
                    </p>

                    <p className="mt-2 font-serif text-sm leading-relaxed text-[#793e2d]">
                      Workbench will remove your saved GitHub connection and its
                      stored credentials. Your locally tracked repositories,
                      issues and pull requests will remain unchanged. You can
                      reconnect your account later.
                    </p>

                    <div className="mt-4 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void handleGitHubDisconnect()}
                        disabled={isDisconnectingGitHub}
                        className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-[#985448] bg-[#985448] px-4 font-serif text-sm font-semibold text-white transition-colors hover:bg-[#814237] disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {isDisconnectingGitHub && (
                          <LoaderCircle size={15} className="animate-spin" />
                        )}

                        {isDisconnectingGitHub
                          ? 'Disconnecting...'
                          : 'Confirm disconnect'}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setShowDisconnectGitHubConfirmation(false)
                        }
                        disabled={isDisconnectingGitHub}
                        className="min-h-10 rounded-lg border border-[#b77b60] px-4 font-serif text-sm font-semibold text-[#793e2d] transition-colors hover:bg-[#efd2bf] disabled:opacity-60"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* GITLAB */}
              <div
                className="rounded-lg border border-[#c9ad7d]/80 p-4 shadow-[0_1px_3px_rgba(81,51,21,0.06)] md:p-5"
                style={parchmentStyle}
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-[#c9ad7d]/80 bg-[#fffaf0]/60">
                    <Image
                      src="/icons/gitlab.png"
                      alt="GitLab logo"
                      width={32}
                      height={32}
                      className="h-[32px] w-[32px] object-contain"
                    />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-serif text-lg font-bold text-[#493321]">
                        GitLab
                      </h3>

                      <span className="rounded-full border border-[#c9ad7d] bg-[#f1dfbd]/70 px-2.5 py-1 font-serif text-xs text-muted">
                        OAuth 2.0
                      </span>
                    </div>

                    <p className="mt-2 font-serif text-sm leading-6 text-muted">
                      Connect your GitLab account to authorize Workbench to
                      access your GitLab contributions.
                    </p>

                    {connected && gitlab?.connection && (
                      <div
                        className="mt-4 rounded-lg border border-[#c9ad7d]/80 p-3 shadow-[0_1px_3px_rgba(81,51,21,0.06)]"
                        style={parchmentStyle}
                      >
                        <p className="font-serif text-xs font-semibold uppercase tracking-wider text-muted">
                          Connected account
                        </p>

                        <p className="mt-2 font-serif text-base font-bold text-[#493321]">
                          @{gitlab.connection.username}
                        </p>

                        <p className="mt-1 font-serif text-xs text-muted">
                          Connected on {formatDate(gitlab.connection.createdAt)}
                        </p>

                        {gitlab.connection.scopes.length > 0 && (
                          <div className="mt-3">
                            <p className="font-serif text-xs font-semibold text-muted">
                              Granted permissions
                            </p>

                            <div className="mt-2 flex flex-wrap gap-2">
                              {gitlab.connection.scopes.map((scope) => {
                                const descriptions: Record<string, string> = {
                                  read_api:
                                    'Allows Workbench to read GitLab API data, such as your projects and contributions. It does not grant permission to modify them.',
                                  read_user:
                                    'Allows Workbench to read your GitLab account profile information.',
                                };

                                return (
                                  <span
                                    key={scope}
                                    className="inline-flex items-center gap-1.5 rounded-md border border-[#c9ad7d] bg-[#fffaf0]/65 px-2 py-1 font-serif text-xs text-[#493321]"
                                  >
                                    {scope}

                                    <span
                                      role="img"
                                      aria-label={
                                        descriptions[scope] ??
                                        `Information about ${scope}`
                                      }
                                      title={
                                        descriptions[scope] ??
                                        `GitLab permission: ${scope}`
                                      }
                                      tabIndex={0}
                                      className="inline-flex cursor-help items-center text-[#80602d] outline-none focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-[#80602d]/50"
                                    >
                                      <Info size={13} />
                                    </span>
                                  </span>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="shrink-0 sm:pt-1">
                    {connected ? (
                      <span className="inline-flex items-center gap-2 rounded-full border border-[#8c9560] bg-[#e5e8d3]/85 px-3 py-1.5 text-xs font-semibold text-[#52613a]">
                        <CheckCircle2 size={14} />
                        Connected
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-2 rounded-full border border-[#c9ad7d] bg-[#f1dfbd]/70 px-3 py-1.5 font-serif text-xs font-semibold text-muted">
                        Not connected
                      </span>
                    )}
                  </div>
                </div>

                {gitlabError && (
                  <div
                    role="alert"
                    className="mb-4 flex items-start gap-2 rounded-lg border border-[#b77b60] bg-[#f4dfd3]/85 p-3 font-serif text-sm text-[#8b4937]"
                  >
                    <AlertCircle size={17} className="mt-0.5 shrink-0" />
                    <p>{gitlabError}</p>
                  </div>
                )}

                {gitlabSuccess && (
                  <div
                    role="status"
                    className="mb-4 flex items-start gap-2 rounded-lg border border-[#8c9560] bg-[#e5e8d3]/85 p-3 font-serif text-sm text-[#52613a]"
                  >
                    <CheckCircle2 size={17} className="mt-0.5 shrink-0" />
                    <p className="min-w-0 flex-1">{gitlabSuccess}</p>
                    <button
                      type="button"
                      onClick={() => setGitlabSuccess('')}
                      aria-label="Dismiss GitLab success message"
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-[#52613a]/10"
                    >
                      <X size={16} />
                    </button>
                  </div>
                )}

                {/* GITLAB ACTIONS */}
                <div className="mt-5 flex flex-col gap-3 border-t border-[#c9ad7d]/80 pt-4 sm:flex-row sm:items-center sm:justify-between">
                  <p className="max-w-md font-serif text-xs leading-relaxed text-muted">
                    {connected
                      ? 'Your GitLab account is linked to this Workbench account.'
                      : 'Connect your GitLab account to enable GitLab integration.'}
                  </p>

                  {connected ? (
                    <button
                      type="button"
                      onClick={() => {
                        setGitlabError('');
                        setShowDisconnectConfirmation(true);
                      }}
                      className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-[#b77b60] bg-[#f4dfd3]/80 px-4 font-serif text-sm font-semibold text-[#8b4937] transition-colors hover:bg-[#efd2bf]"
                    >
                      <Unplug size={16} />
                      Disconnect
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleGitLabConnect}
                      className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-[#9b7b45] bg-[#52613a] px-4 font-serif text-sm font-semibold text-white transition-colors hover:bg-[#43502f]"
                    >
                      Connect GitLab
                      <ArrowUpRight size={15} />
                    </button>
                  )}
                </div>

                {/* DISCONNECT CONFIRMATION */}
                {showDisconnectConfirmation && (
                  <div className="mt-4 rounded-lg border border-[#b77b60] bg-[#f4dfd3]/85 p-4">
                    <p className="font-serif font-bold text-[#793e2d]">
                      Disconnect your GitLab account?
                    </p>

                    <p className="mt-2 font-serif text-sm leading-relaxed text-[#793e2d]">
                      Workbench will remove the saved GitLab connection and its
                      stored credentials. You can reconnect your account later.
                    </p>

                    <div className="mt-4 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void handleGitLabDisconnect()}
                        disabled={isDisconnecting}
                        className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-[#985448] bg-[#985448] px-4 font-serif text-sm font-semibold text-white transition-colors hover:bg-[#814237] disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {isDisconnecting && (
                          <LoaderCircle size={15} className="animate-spin" />
                        )}

                        {isDisconnecting
                          ? 'Disconnecting...'
                          : 'Confirm disconnect'}
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowDisconnectConfirmation(false)}
                        disabled={isDisconnecting}
                        className="min-h-10 rounded-lg border border-[#b77b60] px-4 font-serif text-sm font-semibold text-[#793e2d] transition-colors hover:bg-[#efd2bf] disabled:opacity-60"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* GOOGLE */}
              <div
                className="rounded-lg border border-[#c9ad7d]/80 p-4 shadow-[0_1px_3px_rgba(81,51,21,0.06)] md:p-5"
                style={parchmentStyle}
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-[#c9ad7d]/80 bg-[#fffaf0]/60">
                    <Image
                      src="/icons/google.svg"
                      alt="Google logo"
                      width={30}
                      height={30}
                      className="h-[30px] w-[30px] object-contain"
                    />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-serif text-lg font-bold text-[#493321]">
                        Google
                      </h3>

                      <span className="rounded-full border border-[#c9ad7d] bg-[#f1dfbd]/70 px-2.5 py-1 font-serif text-xs text-muted">
                        Sign-in
                      </span>
                    </div>

                    <p className="mt-2 font-serif text-sm leading-6 text-muted">
                      Connect your Google account to sign in to Workbench using
                      Google.
                    </p>

                    {google && !google.hasPassword && google.connected && (
                      <p className="mt-3 font-serif text-xs leading-relaxed text-muted">
                        Google is currently your only sign-in method. Set a
                        password before disconnecting Google.
                      </p>
                    )}
                  </div>

                  <div className="shrink-0 sm:pt-1">
                    {google?.connected ? (
                      <span className="inline-flex items-center gap-2 rounded-full border border-[#8c9560] bg-[#e5e8d3]/85 px-3 py-1.5 text-xs font-semibold text-[#52613a]">
                        <CheckCircle2 size={14} />
                        Connected
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-2 rounded-full border border-[#c9ad7d] bg-[#f1dfbd]/70 px-3 py-1.5 font-serif text-xs font-semibold text-muted">
                        Not connected
                      </span>
                    )}
                  </div>
                </div>

                {googleError && (
                  <div
                    role="alert"
                    className="mt-4 flex items-start gap-2 rounded-lg border border-[#b77b60] bg-[#f4dfd3]/85 p-3 font-serif text-sm text-[#8b4937]"
                  >
                    <AlertCircle size={17} className="mt-0.5 shrink-0" />
                    <p>{googleError}</p>
                  </div>
                )}

                {googleSuccess && (
                  <div
                    role="status"
                    className="mt-4 flex items-center justify-between gap-3 rounded-lg border border-[#8c9560] bg-[#e5e8d3]/85 p-3 font-serif text-sm text-[#52613a]"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <CheckCircle2 size={17} className="shrink-0" />
                      <p>{googleSuccess}</p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setGoogleSuccess('')}
                      aria-label="Dismiss Google success message"
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-[#52613a]/10"
                    >
                      <X size={16} />
                    </button>
                  </div>
                )}

                <div className="mt-5 flex flex-col gap-3 border-t border-[#c9ad7d]/80 pt-4 sm:flex-row sm:items-center sm:justify-between">
                  <p className="max-w-md font-serif text-xs leading-relaxed text-muted">
                    {google?.connected
                      ? 'Your Google account is linked to this Workbench account.'
                      : 'Link your Google account as an additional sign-in method.'}
                  </p>

                  {google?.connected ? (
                    <button
                      type="button"
                      onClick={() => {
                        setGoogleError('');
                        setGoogleSuccess('');
                        setShowDisconnectGoogleConfirmation(true);
                      }}
                      disabled={!google.hasPassword}
                      title={
                        !google.hasPassword
                          ? 'Set a password before disconnecting Google.'
                          : undefined
                      }
                      className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-[#b77b60] bg-[#f4dfd3]/80 px-4 font-serif text-sm font-semibold text-[#8b4937] transition-colors hover:bg-[#efd2bf] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Unplug size={16} />
                      Disconnect
                    </button>
                  ) : (
                    <div className="flex min-h-10 items-center">
                      {isConnectingGoogle ? (
                        <div className="flex items-center gap-2 font-serif text-xs text-muted">
                          <LoaderCircle size={15} className="animate-spin" />
                          Connecting Google account...
                        </div>
                      ) : (
                        <>
                          {!googleReady && !googleError && (
                            <div className="flex items-center gap-2 font-serif text-xs text-muted">
                              <LoaderCircle
                                size={15}
                                className="animate-spin"
                              />
                              Preparing Google sign-in...
                            </div>
                          )}

                          <div
                            ref={googleButtonRef}
                            className={!googleReady ? 'hidden' : 'block'}
                          />
                        </>
                      )}
                    </div>
                  )}
                </div>

                {showDisconnectGoogleConfirmation && (
                  <div className="mt-4 rounded-lg border border-[#b77b60] bg-[#f4dfd3]/85 p-4">
                    <p className="font-serif font-bold text-[#793e2d]">
                      Disconnect your Google account?
                    </p>

                    <p className="mt-2 font-serif text-sm leading-relaxed text-[#793e2d]">
                      Google will no longer be available as a sign-in method for
                      this Workbench account. You can reconnect it later.
                    </p>

                    <div className="mt-4 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void handleGoogleDisconnect()}
                        disabled={isDisconnectingGoogle}
                        className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-[#985448] bg-[#985448] px-4 font-serif text-sm font-semibold text-white transition-colors hover:bg-[#814237] disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {isDisconnectingGoogle && (
                          <LoaderCircle size={15} className="animate-spin" />
                        )}
                        {isDisconnectingGoogle
                          ? 'Disconnecting...'
                          : 'Confirm disconnect'}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setShowDisconnectGoogleConfirmation(false)
                        }
                        disabled={isDisconnectingGoogle}
                        className="min-h-10 rounded-lg border border-[#b77b60] px-4 font-serif text-sm font-semibold text-[#793e2d] transition-colors hover:bg-[#efd2bf] disabled:opacity-60"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* ================================= */}
          {/* SECURITY */}
          {/* ================================= */}

          <section
            id="security"
            className="scroll-mt-6 rounded-xl border border-[#c49b5e] p-5 shadow-[0_2px_7px_rgba(81,51,21,0.09)] md:p-6"
            style={parchmentStyle}
          >
            <div className="mb-6">
              <div className="flex items-center gap-2">
                <ShieldCheck size={20} className="text-[#80602d]" />

                <h2 className="font-serif text-xl font-semibold text-[#493321]">
                  Security
                </h2>
              </div>

              <p className="mt-2 font-serif text-sm leading-6 text-muted">
                Manage access to your personal contribution workspace.
              </p>
            </div>

            {/* CHANGE PASSWORD */}
            <div
              className="rounded-lg border border-[#c9ad7d]/80 p-4 shadow-[0_1px_3px_rgba(81,51,21,0.06)] md:p-5"
              style={parchmentStyle}
            >
              <div className="mb-5 flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#c9ad7d]/80 bg-[#fffaf0]/60">
                  <ShieldCheck size={21} className="text-[#80602d]" />
                </div>

                <div>
                  <h3 className="font-serif text-base font-bold text-[#493321]">
                    Change password
                  </h3>

                  <p className="mt-1 font-serif text-sm leading-relaxed text-muted">
                    Update your account password to keep your workspace secure.
                  </p>
                </div>
              </div>

              <form
                onSubmit={handleChangePassword}
                className="max-w-xl space-y-4"
              >
                <div>
                  <label
                    htmlFor="currentPassword"
                    className="mb-2 block font-serif text-sm font-semibold text-[#493321]"
                  >
                    Current password
                  </label>

                  <div className="relative">
                    <input
                      id="currentPassword"
                      name="currentPassword"
                      type={showCurrentPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      minLength={1}
                      maxLength={128}
                      value={currentPassword}
                      onChange={(event) =>
                        setCurrentPassword(event.target.value)
                      }
                      disabled={isChangingPassword}
                      placeholder="Enter your current password"
                      className="min-h-11 w-full rounded-lg border border-[#b99a70] bg-[#fff5e3]/80 px-3 pr-12 font-serif text-sm text-[#493321] outline-none transition-colors focus:border-[#68734d] focus:ring-2 focus:ring-[#68734d]/20 disabled:opacity-60"
                    />

                    <button
                      type="button"
                      onClick={() =>
                        setShowCurrentPassword(!showCurrentPassword)
                      }
                      aria-label={
                        showCurrentPassword ? 'Hide password' : 'Show password'
                      }
                      className="absolute inset-y-0 right-0 flex w-12 cursor-pointer items-center justify-center text-[#75643d] hover:text-[#493321]"
                    >
                      <PasswordVisibilityIcon visible={showCurrentPassword} />
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="newPassword"
                    className="mb-2 block font-serif text-sm font-semibold text-[#493321]"
                  >
                    New password
                  </label>

                  <div className="relative">
                    <input
                      id="newPassword"
                      name="newPassword"
                      type={showNewPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      minLength={12}
                      maxLength={128}
                      value={newPassword}
                      onChange={(event) => setNewPassword(event.target.value)}
                      disabled={isChangingPassword}
                      placeholder="Enter your new password"
                      className="min-h-11 w-full rounded-lg border border-[#b99a70] bg-[#fff5e3]/80 px-3 pr-12 font-serif text-sm text-[#493321] outline-none transition-colors focus:border-[#68734d] focus:ring-2 focus:ring-[#68734d]/20 disabled:opacity-60"
                    />

                    <button
                      type="button"
                      onClick={() => setShowNewPassword(!showNewPassword)}
                      aria-label={
                        showNewPassword ? 'Hide password' : 'Show password'
                      }
                      className="absolute inset-y-0 right-0 flex w-12 cursor-pointer items-center justify-center text-[#75643d] hover:text-[#493321]"
                    >
                      <PasswordVisibilityIcon visible={showNewPassword} />
                    </button>
                  </div>

                  <p className="mt-2 font-serif text-xs text-muted">
                    Use between 12 and 128 characters.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="confirmNewPassword"
                    className="mb-2 block font-serif text-sm font-semibold text-[#493321]"
                  >
                    Confirm new password
                  </label>

                  <div className="relative">
                    <input
                      id="confirmNewPassword"
                      name="confirmNewPassword"
                      type={showConfirmNewPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      minLength={12}
                      maxLength={128}
                      value={confirmNewPassword}
                      onChange={(event) =>
                        setConfirmNewPassword(event.target.value)
                      }
                      disabled={isChangingPassword}
                      placeholder="Confirm your new password"
                      className="min-h-11 w-full rounded-lg border border-[#b99a70] bg-[#fff5e3]/80 px-3 pr-12 font-serif text-sm text-[#493321] outline-none transition-colors focus:border-[#68734d] focus:ring-2 focus:ring-[#68734d]/20 disabled:opacity-60"
                    />

                    <button
                      type="button"
                      onClick={() =>
                        setShowConfirmNewPassword(!showConfirmNewPassword)
                      }
                      aria-label={
                        showConfirmNewPassword
                          ? 'Hide password'
                          : 'Show password'
                      }
                      className="absolute inset-y-0 right-0 flex w-12 cursor-pointer items-center justify-center text-[#75643d] hover:text-[#493321]"
                    >
                      <PasswordVisibilityIcon
                        visible={showConfirmNewPassword}
                      />
                    </button>
                  </div>
                </div>

                {passwordError && (
                  <div
                    role="alert"
                    className="flex items-start justify-between gap-3 rounded-lg border border-[#b77b60] bg-[#f4dfd3]/85 p-3 font-serif text-sm text-[#8b4937]"
                  >
                    <div className="flex min-w-0 items-start gap-2">
                      <AlertCircle size={17} className="mt-0.5 shrink-0" />
                      <p>{passwordError}</p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setPasswordError('')}
                      aria-label="Dismiss password error"
                      className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-[#8b4937] transition-colors hover:bg-[#8b4937]/10"
                    >
                      <X size={17} />
                    </button>
                  </div>
                )}

                {passwordSuccess && (
                  <div
                    role="status"
                    className="flex items-start gap-2 rounded-lg border border-[#8c9560] bg-[#e5e8d3]/85 p-3 font-serif text-sm text-[#52613a]"
                  >
                    <CheckCircle2 size={17} className="mt-0.5 shrink-0" />
                    <p>{passwordSuccess}</p>
                  </div>
                )}

                <div className="border-t border-[#c9ad7d]/80 pt-4">
                  <button
                    type="submit"
                    disabled={
                      isChangingPassword ||
                      !currentPassword ||
                      newPassword.length < 12 ||
                      newPassword !== confirmNewPassword ||
                      currentPassword === newPassword
                    }
                    className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-[#68734d] bg-[#52613a] px-4 font-serif text-sm font-semibold text-white transition-colors hover:bg-[#43502f] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isChangingPassword ? (
                      <LoaderCircle size={16} className="animate-spin" />
                    ) : (
                      <ShieldCheck size={16} />
                    )}

                    {isChangingPassword
                      ? 'Changing password...'
                      : 'Update password'}
                  </button>
                </div>
              </form>
            </div>

            {/* CURRENT SESSION */}
            <div
              className="rounded-lg border border-[#c9ad7d]/80 p-4 shadow-[0_1px_3px_rgba(81,51,21,0.06)] md:p-5"
              style={parchmentStyle}
            >
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#c9ad7d]/80 bg-[#fffaf0]/60">
                  <LogOut size={21} className="text-[#80602d]" />
                </div>

                <div className="min-w-0 flex-1">
                  <h3 className="font-serif text-base font-bold text-[#493321]">
                    Current session
                  </h3>

                  <p className="mt-1 font-serif text-sm leading-relaxed text-muted">
                    Sign out of your Workbench account on this device.
                  </p>
                </div>

                {signOutError && (
                  <div
                    role="alert"
                    className="rounded-lg border border-[#b77b60] bg-[#f4dfd3]/85 p-3 font-serif text-sm text-[#8b4937] sm:max-w-xs"
                  >
                    <div className="flex items-start gap-2">
                      <AlertCircle size={17} className="mt-0.5 shrink-0" />
                      <p>{signOutError}</p>
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  disabled={isSigningOut}
                  className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-lg border border-[#b77b60] bg-[#f4dfd3]/80 px-4 font-serif text-sm font-semibold text-[#8b4937] transition-colors hover:bg-[#efd2bf] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isSigningOut ? (
                    <LoaderCircle size={16} className="animate-spin" />
                  ) : (
                    <LogOut size={16} />
                  )}

                  {isSigningOut ? 'Signing out...' : 'Sign out'}
                </button>
              </div>
            </div>

            <p className="mt-4 font-serif text-xs leading-relaxed text-muted">
              Signing out ends your current session on this device. Your account
              and all saved data will remain intact.
            </p>
          </section>

          {/* ================================= */}
          {/* PRIVACY & ANALYTICS */}
          {/* ================================= */}

          <section
            id="privacy"
            className="scroll-mt-6 rounded-xl border border-[#c49b5e] p-5 shadow-[0_2px_7px_rgba(81,51,21,0.09)] md:p-6"
            style={parchmentStyle}
          >
            <div className="mb-5">
              <div className="flex items-center gap-2">
                <ShieldCheck size={20} className="text-[#80602d]" />

                <h2 className="font-serif text-xl font-semibold text-[#493321]">
                  Privacy & Analytics
                </h2>
              </div>

              <p className="mt-2 font-serif text-sm leading-6 text-muted">
                Manage your optional product analytics preference.
              </p>
            </div>

            <div
              className="rounded-lg border border-[#c9ad7d]/80 p-4 shadow-[0_1px_3px_rgba(81,51,21,0.06)] md:p-5"
              style={parchmentStyle}
            >
              <h3 className="font-serif text-base font-bold text-[#493321]">
                Optional product analytics
              </h3>

              <p className="mt-2 font-serif text-sm leading-relaxed text-muted">
                Analytics help us understand how people discover and use the OSS
                Contribution Workbench so we can improve the product. These
                analytics are optional, and you can change your preference at
                any time.
              </p>

              <div className="mt-4 border-t border-[#c9ad7d]/80 pt-4">
                <button
                  type="button"
                  onClick={() => {
                    window.dispatchEvent(
                      new Event(ANALYTICS_PREFERENCES_OPEN_EVENT),
                    );
                  }}
                  className="inline-flex min-h-10 items-center justify-center rounded-lg border border-[#68734d] bg-[#52613a] px-4 font-serif text-sm font-semibold text-white transition-colors hover:bg-[#43502f] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#68734d] focus-visible:ring-offset-2"
                >
                  Review analytics preferences
                </button>
              </div>
            </div>
          </section>

          {/* ================================= */}
          {/* ABOUT */}
          {/* ================================= */}

          <section
            id="about"
            className="scroll-mt-6 rounded-xl border border-[#c49b5e] p-5 shadow-[0_2px_7px_rgba(81,51,21,0.09)] md:p-6"
            style={parchmentStyle}
          >
            <div className="mb-5 flex items-center gap-2">
              <CircleHelp size={20} className="text-[#80602d]" />

              <h2 className="font-serif text-xl font-semibold text-[#493321]">
                About
              </h2>
            </div>

            {/* WORKBENCH INFORMATION */}
            <div
              className="flex flex-col gap-4 rounded-lg border border-[#c9ad7d]/80 p-4 shadow-[0_1px_3px_rgba(81,51,21,0.06)] sm:flex-row sm:items-center md:p-5"
              style={parchmentStyle}
            >
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-[#c9ad7d]/80 bg-[#fffaf0]/60">
                <GitBranch size={26} className="text-[#80602d]" />
              </div>

              <div>
                <h3 className="font-serif text-lg font-bold text-[#493321]">
                  OSS Contribution Workbench
                </h3>

                <p className="mt-1 font-serif text-sm leading-6 text-muted">
                  Your personal workspace for organising open-source
                  repositories, tracking issues and managing pull requests.
                </p>
              </div>
            </div>

            <div className="mt-5 border-t border-[#c9ad7d]/80 pt-4">
              <p className="font-serif text-sm italic text-muted">
                Built for thoughtful open-source work.
              </p>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
