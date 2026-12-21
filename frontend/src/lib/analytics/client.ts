import posthog from 'posthog-js';

const POSTHOG_KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY;
const POSTHOG_HOST = process.env.NEXT_PUBLIC_POSTHOG_HOST;

let isInitialized = false;
let pendingUserId: string | null = null;

export function initializeAnalytics() {
  if (
    typeof window === 'undefined' ||
    isInitialized ||
    !POSTHOG_KEY ||
    !POSTHOG_HOST
  ) {
    return;
  }

  posthog.init(POSTHOG_KEY, {
    api_host: POSTHOG_HOST,
    defaults: '2026-08-30',
    autocapture: false,
    capture_pageview: false,
    capture_pageleave: false,
    disable_session_recording: true,
    person_profiles: 'identified_only',
  });

  isInitialized = true;
}

export function enableAnalytics() {
  if (!isInitialized) {
    initializeAnalytics();
  }

  if (isInitialized) {
    posthog.opt_in_capturing({ captureEventName: false });

    if (pendingUserId) {
      posthog.identify(pendingUserId);
    }
  }
}

export function disableAnalytics() {
  if (isInitialized) {
    posthog.opt_out_capturing();
  }
}

export function trackEvent(
  event: string,
  properties?: Record<string, string | number | boolean>,
) {
  if (!isInitialized || !posthog.has_opted_in_capturing()) {
    return;
  }

  posthog.capture(event, properties);
}

export const ANALYTICS_PREFERENCES_OPEN_EVENT = 'analytics-preferences-open';

export function requestAnalyticsPreferences() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(ANALYTICS_PREFERENCES_OPEN_EVENT));
  }
}

export function identifyAnalyticsUser(userId: string) {
  if (!userId) {
    return;
  }

  pendingUserId = userId;

  if (isInitialized && posthog.has_opted_in_capturing()) {
    posthog.identify(userId);
  }
}

export function resetAnalyticsIdentity() {
  pendingUserId = null;

  if (isInitialized) {
    posthog.reset();
  }
}
