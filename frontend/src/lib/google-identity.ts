export type GoogleCredentialResponse = {
  credential: string;
};

type GoogleIdentityConfiguration = {
  clientId: string;
  nonce: string;
  callback: (response: GoogleCredentialResponse) => void;
};

type GoogleButtonConfiguration = {
  type: 'standard';
  theme: 'outline';
  size: 'large';
  text: 'continue_with';
  shape: 'rectangular';
  logo_alignment: 'left';
  width: number;
};

type GoogleIdentityAPI = {
  initialize: (configuration: {
    client_id: string;
    nonce: string;
    callback: (response: GoogleCredentialResponse) => void;
  }) => void;

  prompt: () => void;

  renderButton: (
    parent: HTMLElement,
    options: GoogleButtonConfiguration,
  ) => void;
};

declare global {
  interface Window {
    google?: {
      accounts: {
        id: GoogleIdentityAPI;
      };
    };
  }
}

let scriptPromise: Promise<void> | null = null;
let initialized = false;

export function loadGoogleIdentity(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(
      new Error('Google Identity Services requires a browser.'),
    );
  }

  if (window.google?.accounts?.id) {
    return Promise.resolve();
  }

  if (scriptPromise) {
    return scriptPromise;
  }

  scriptPromise = new Promise<void>((resolve, reject) => {
    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]',
    );

    if (existingScript) {
      existingScript.addEventListener('load', () => resolve(), {
        once: true,
      });

      existingScript.addEventListener(
        'error',
        () => {
          scriptPromise = null;
          reject(new Error('Google Identity Services could not be loaded.'));
        },
        { once: true },
      );

      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;

    script.onload = () => resolve();

    script.onerror = () => {
      scriptPromise = null;
      reject(new Error('Google Identity Services could not be loaded.'));
    };

    document.head.appendChild(script);
  });

  return scriptPromise;
}

export async function initializeGoogleIdentity(
  configuration: GoogleIdentityConfiguration,
): Promise<void> {
  await loadGoogleIdentity();

  if (!window.google?.accounts.id) {
    throw new Error('Google Identity Services is unavailable.');
  }

  window.google.accounts.id.initialize({
    client_id: configuration.clientId,
    nonce: configuration.nonce,
    callback: configuration.callback,
  });

  initialized = true;
}

export async function renderGoogleIdentityButton(
  container: HTMLElement,
  configuration: GoogleIdentityConfiguration,
): Promise<void> {
  await initializeGoogleIdentity(configuration);

  if (!window.google?.accounts.id) {
    throw new Error('Google Identity Services is unavailable.');
  }

  container.replaceChildren();

  window.google.accounts.id.renderButton(container, {
    type: 'standard',
    theme: 'outline',
    size: 'large',
    text: 'continue_with',
    shape: 'rectangular',
    logo_alignment: 'left',
    width: 250,
  });
}

export function promptGoogleIdentity(): void {
  if (!initialized || !window.google?.accounts.id) {
    throw new Error('Google Identity Services has not been initialized.');
  }

  window.google.accounts.id.prompt();
}
