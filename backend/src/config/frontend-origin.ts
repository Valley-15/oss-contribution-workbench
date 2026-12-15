const DEVELOPMENT_FRONTEND_URL = 'http://localhost:3000';

function resolveFrontendUrl(): URL {
  const isProduction = process.env.NODE_ENV === 'production';

  const configuredUrl = process.env.FRONTEND_URL;

  if (isProduction && !configuredUrl) {
    throw new Error('FRONTEND_URL must be configured in production.');
  }

  const frontendUrl = configuredUrl || DEVELOPMENT_FRONTEND_URL;

  let parsedUrl: URL;

  try {
    parsedUrl = new URL(frontendUrl);
  } catch {
    throw new Error('FRONTEND_URL must be a valid absolute URL.');
  }

  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    throw new Error('FRONTEND_URL must use HTTP or HTTPS.');
  }

  if (
    parsedUrl.username ||
    parsedUrl.password ||
    parsedUrl.pathname !== '/' ||
    parsedUrl.search ||
    parsedUrl.hash
  ) {
    throw new Error(
      'FRONTEND_URL must contain only an origin, without credentials, paths, query parameters, or fragments.',
    );
  }

  if (isProduction && parsedUrl.protocol !== 'https:') {
    throw new Error('FRONTEND_URL must use HTTPS in production.');
  }

  return parsedUrl;
}

export function getFrontendOrigin(): string {
  return resolveFrontendUrl().origin;
}

export function getFrontendUrl(): string {
  return resolveFrontendUrl().origin;
}
