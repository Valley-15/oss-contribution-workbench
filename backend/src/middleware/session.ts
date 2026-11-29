import 'dotenv/config';
import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';

const sessionSecret = process.env.SESSION_SECRET;
const databaseUrl = process.env.DATABASE_URL;

if (!sessionSecret) {
  throw new Error('SESSION_SECRET is not configured');
}

if (!databaseUrl) {
  throw new Error('DATABASE_URL is not configured');
}

const PgSessionStore = connectPgSimple(session);

export const sessionMiddleware = session({
  store: new PgSessionStore({
    conString: databaseUrl,
    createTableIfMissing: true,
  }),

  name: 'oss.sid',
  secret: sessionSecret,

  resave: false,
  saveUninitialized: false,

  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  },
});
