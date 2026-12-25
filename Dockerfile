# syntax=docker/dockerfile:1
# Fly.io builds this from the top of the repository. The app uses Next.js standalone output, so the runtime image
# holds only what it traced: frontend/server.js, its static files, and the public landing page.
FROM node:24-bookworm-slim AS base
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app

FROM base AS deps
COPY package.json package-lock.json ./
COPY frontend/package.json frontend/
COPY backend/package.json backend/
COPY shared/package.json shared/
RUN npm ci

FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Public settings the front page and the browser build read. npm run deploy passes these from .env.live.
ARG APP_URL
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
ARG GOOGLE_SIGN_IN
ARG SUPPORT_EMAIL
ARG COMPANY_LEGAL_NAME
ARG COMPANY_ADDRESS
# Fly's image runs the small standalone server. `npm run stack --built` and the browser tests use `next start`.
ENV NEXT_STANDALONE=1
# The landing page says "Drafts in your voice" only when a model is configured. Its key never goes into the image.
RUN --mount=type=secret,id=LLM_API_KEY,required=false \
    --mount=type=secret,id=LLM_BASE_URL,required=false \
    --mount=type=secret,id=LLM_MODEL,required=false \
    LLM_API_KEY="$(cat /run/secrets/LLM_API_KEY 2>/dev/null || true)" \
    LLM_BASE_URL="$(cat /run/secrets/LLM_BASE_URL 2>/dev/null || true)" \
    LLM_MODEL="$(cat /run/secrets/LLM_MODEL 2>/dev/null || true)" \
    npm run build

FROM base AS runner
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
COPY --from=build /app/frontend/.next/standalone ./
COPY --from=build /app/frontend/.next/static ./frontend/.next/static
COPY --from=build /app/frontend/public ./frontend/public
EXPOSE 3000
CMD ["node", "frontend/server.js"]
