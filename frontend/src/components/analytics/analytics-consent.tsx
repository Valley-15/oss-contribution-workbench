'use client';
import { usePathname } from 'next/navigation';
import { useEffect, useState, useSyncExternalStore } from 'react';

import {
  enableAnalytics,
  disableAnalytics,
  trackEvent,
  ANALYTICS_PREFERENCES_OPEN_EVENT,
} from '@/lib/analytics/client';

type ConsentPreference = 'accepted' | 'rejected' | 'loading';

const CONSENT_STORAGE_KEY = 'oss-workbench-analytics-consent';

const CONSENT_CHANGE_EVENT = 'analytics-consent-change';

function subscribe(callback: () => void) {
  window.addEventListener('storage', callback);
  window.addEventListener(CONSENT_CHANGE_EVENT, callback);

  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener(CONSENT_CHANGE_EVENT, callback);
  };
}

function getSnapshot(): ConsentPreference | null {
  const preference = localStorage.getItem(CONSENT_STORAGE_KEY);

  if (preference === 'accepted' || preference === 'rejected') {
    return preference;
  }

  return null;
}

function getServerSnapshot(): ConsentPreference | null {
  return 'loading';
}

export default function AnalyticsConsent() {
  const pathname = usePathname();

  const preference = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  );

  const [isVisible, setIsVisible] = useState(false);
  const [confirmation, setConfirmation] = useState<ConsentPreference | null>(
    null,
  );

  useEffect(() => {
    if (preference === 'accepted') {
      enableAnalytics();

      const pageType =
        pathname === '/'
          ? 'public'
          : ['/login', '/register', '/forgot-password', '/reset-password'].some(
                (path) => pathname === path || pathname.startsWith(`${path}/`),
              )
            ? 'auth'
            : 'workspace';

      trackEvent('page_viewed', {
        page_type: pageType,
      });
    } else if (preference === 'rejected') {
      disableAnalytics();
    }
  }, [preference, pathname]);

  useEffect(() => {
    function handleOpenPreferences() {
      setConfirmation(null);
      setIsVisible(true);
    }

    window.addEventListener(
      ANALYTICS_PREFERENCES_OPEN_EVENT,
      handleOpenPreferences,
    );

    return () => {
      window.removeEventListener(
        ANALYTICS_PREFERENCES_OPEN_EVENT,
        handleOpenPreferences,
      );
    };
  }, []);

  useEffect(() => {
    if (confirmation === null) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      setConfirmation(null);
    }, 2000);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [confirmation]);

  function handleConsent(choice: ConsentPreference) {
    localStorage.setItem(CONSENT_STORAGE_KEY, choice);

    window.dispatchEvent(new Event(CONSENT_CHANGE_EVENT));

    setIsVisible(false);
    setConfirmation(choice);
  }

  const showConsentNotice = preference === null || isVisible;

  return (
    <>
      {showConsentNotice ? (
        <div
          role="dialog"
          aria-label="Analytics preferences"
          aria-describedby="analytics-consent-description"
          className="fixed bottom-4 right-4 z-[100] w-[calc(100%-2rem)] max-w-md rounded-xl border border-[#d8c6a5] bg-[#faf6ed] p-5 text-[#403528] shadow-xl"
        >
          <h2 className="text-lg font-semibold">Your privacy matters</h2>

          <p
            id="analytics-consent-description"
            className="mt-2 text-sm leading-relaxed text-[#6b5b48]"
          >
            We use optional analytics to understand how people discover and use
            the OSS Contribution Workbench. This helps us improve the product.
            No optional analytics will run unless you allow it.
          </p>

          <p className="mt-2 text-xs text-[#806f5b]">
            You can change your preference anytime from{' '}
            <span className="font-semibold">
              Settings → Privacy & Analytics
            </span>
            .
          </p>

          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => handleConsent('rejected')}
              className="rounded-lg border border-[#cbb997] px-4 py-2 text-sm font-medium text-[#514331] transition hover:bg-[#eee5d5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8b7355]"
            >
              Reject
            </button>

            <button
              type="button"
              onClick={() => handleConsent('accepted')}
              className="rounded-lg bg-[#66513b] px-4 py-2 text-sm font-medium text-[#fffaf0] transition hover:bg-[#51402f] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8b7355] focus-visible:ring-offset-2"
            >
              Accept analytics
            </button>
          </div>
        </div>
      ) : confirmation !== null ? (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 right-4 z-[100] w-[calc(100%-2rem)] max-w-sm rounded-xl border border-[#d8c6a5] bg-[#faf6ed] p-4 text-[#403528] shadow-xl"
        >
          <div className="flex items-start gap-3">
            <span className="mt-0.5 text-[#66764c]">
              {confirmation === 'accepted' ? '✓' : '🛡'}
            </span>

            <div>
              <p className="text-sm font-semibold">
                {confirmation === 'accepted'
                  ? 'Analytics enabled'
                  : 'Analytics disabled'}
              </p>

              <p className="mt-1 text-xs leading-relaxed text-[#6b5b48]">
                {confirmation === 'accepted'
                  ? 'Thank you! Your preference has been saved. You can change it anytime from Settings → Privacy & Analytics.'
                  : 'Your preference has been saved. No optional analytics will be collected. You can change it anytime from Settings → Privacy & Analytics.'}
              </p>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
