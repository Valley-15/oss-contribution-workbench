
# --------------------------------------------------
# Base image
# --------------------------------------------------
FROM node:22-bookworm-slim AS base

WORKDIR /app


# --------------------------------------------------
# Install dependencies
# --------------------------------------------------
FROM base AS dependencies

COPY package.json package-lock.json ./

RUN npm ci


# --------------------------------------------------
# Build Next.js standalone application
# --------------------------------------------------
FROM base AS builder

COPY --from=dependencies /app/node_modules ./node_modules
COPY . .

# These values are supplied during Docker Compose builds.
# BACKEND_URL is evaluated when Next.js generates rewrites.
ARG BACKEND_URL
ARG NEXT_PUBLIC_GOOGLE_CLIENT_ID

ENV BACKEND_URL=${BACKEND_URL}
ENV NEXT_PUBLIC_GOOGLE_CLIENT_ID=${NEXT_PUBLIC_GOOGLE_CLIENT_ID}

RUN npm run build


# --------------------------------------------------
# Production runtime
# --------------------------------------------------
FROM base AS runner

ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0
ENV PORT=3000

COPY --from=builder --chown=node:node /app/public ./public
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static

USER node

EXPOSE 3000

CMD ["node", "server.js"]
