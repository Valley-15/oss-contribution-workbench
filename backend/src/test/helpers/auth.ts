const API_ORIGIN = 'http://localhost:3000';

export interface TestUser {
  id: string;
  name: string;
  email: string;
  cookie: string;
}

export async function registerAndLogin(
  baseUrl: string,
  email: string,
): Promise<TestUser> {
  const password = 'TestPassword!2026';

  const registerResponse = await fetch(`${baseUrl}/api/v1/auth/register`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: API_ORIGIN,
    },
    body: JSON.stringify({
      name: 'Integration Test User',
      email,
      password,
    }),
  });

  if (registerResponse.status !== 201) {
    throw new Error(
      `Test registration failed: ${registerResponse.status} ${await registerResponse.text()}`,
    );
  }

  const loginResponse = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: API_ORIGIN,
    },
    body: JSON.stringify({ email, password }),
  });

  if (loginResponse.status !== 200) {
    throw new Error(
      `Test login failed: ${loginResponse.status} ${await loginResponse.text()}`,
    );
  }

  const result = await loginResponse.json();
  const setCookie = loginResponse.headers.get('set-cookie');

  if (!setCookie) {
    throw new Error('Login did not return a session cookie');
  }

  return {
    ...result.user,
    cookie: setCookie.split(';')[0],
  };
}
