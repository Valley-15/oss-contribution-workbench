# --------------------------------------------------
# Base image
# --------------------------------------------------
FROM node:22-bookworm-slim AS base

# Install OpenSSL for Prisma compatibility.
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app


# --------------------------------------------------
# Install all dependencies
# --------------------------------------------------
FROM base AS dependencies

COPY package.json package-lock.json ./

RUN npm ci


# --------------------------------------------------
# Generate Prisma Client and build TypeScript
# --------------------------------------------------
FROM dependencies AS builder

COPY . .

# Prisma 7 uses the custom configuration file.
# The placeholder URL is only for client generation;
# no database connection is made during this step.
RUN DATABASE_URL="postgresql://docker:docker@localhost:5432/docker" \
    npx prisma generate --config prisma7.config.ts

RUN npm run build


# --------------------------------------------------
# Migration image target
# --------------------------------------------------
FROM builder AS migrator

CMD ["npx", "prisma", "migrate", "deploy", "--config", "prisma7.config.ts"]


# --------------------------------------------------
# Install production dependencies only
# --------------------------------------------------
FROM dependencies AS production-dependencies

RUN npm prune --omit=dev


# --------------------------------------------------
# Production runtime
# --------------------------------------------------
FROM base AS runner

ENV NODE_ENV=production

COPY --from=production-dependencies --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/dist ./dist
COPY --from=builder --chown=node:node /app/package.json ./package.json

USER node

EXPOSE 3001

CMD ["node", "dist/server.js"]
