FROM node:24.24.0-alpine3.25@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS node-base

FROM node-base AS builder

WORKDIR /app

# Build the contracts package first (composite project dependency)
COPY package.json package-lock.json ./
COPY packages/contracts/package.json packages/contracts/package.json

# Build-provenance helpers are copied before `npm ci` so the revision check
# below fails in ~1s instead of after the dependency install. `scripts` does
# not affect dependency resolution, so this keeps the npm layer cached.
COPY scripts scripts

# Build provenance. `.git` is excluded from the build context, so the revision
# is passed in as a build argument; REQUIRE_GIT_REVISION turns a missing or
# non-revision value into a BUILD FAILURE below. An artifact that cannot name
# the revision it was built from must not be deployable, so the check fails
# closed. Local `npm run build` outside Docker is unaffected: it keeps the
# documented development fallback (git rev-parse --short=12 HEAD, then
# "unknown"). The revision never affects the content fingerprint.
ARG GIT_REVISION
ENV GIT_REVISION=${GIT_REVISION} \
    REQUIRE_GIT_REVISION=true
RUN node scripts/build-info.js --check

RUN npm ci --ignore-scripts

COPY tsconfig.json ./
COPY packages/contracts packages/contracts
COPY src src

# Build both the contracts package and the main application. `npm run build`
# re-runs the revision check and writes dist/build-info.json (source
# fingerprint) before compiling.
RUN npx -w packages/contracts tsc && npm run build


FROM node-base AS production-dependencies

WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev


# Use a clean Alpine stage so npm, Corepack and Yarn never enter the runtime
# layers. The pinned Alpine image predates the BusyBox fixes in v3.25 main.
FROM alpine:3.25.1@sha256:deacde40308b959536d03736c06b3d40e090189155a25fe244ec5c606cf9dc2e AS production

RUN apk add --no-cache \
        busybox=1.38.0-r13 \
        busybox-binsh=1.38.0-r13 \
        ssl_client=1.38.0-r13 \
        libatomic=15.2.0-r9 \
        libgcc=15.2.0-r9 \
        libstdc++=15.2.0-r9 \
    && addgroup -g 1000 node \
    && adduser -u 1000 -G node -s /bin/sh -D node

COPY --from=node-base /usr/local/bin/node /usr/local/bin/docker-entrypoint.sh /usr/local/bin/

WORKDIR /app

# Same build argument, surfaced as the standard OCI provenance label so
# `docker inspect` and any registry report the source revision as well. The
# value is already validated by the builder stage, which refuses to build
# without a real revision.
ARG GIT_REVISION
LABEL org.opencontainers.image.revision=${GIT_REVISION}

ENV NODE_ENV=production
ARG PORT=3000
ENV PORT=$PORT

COPY --from=production-dependencies /app/package.json /app/package-lock.json ./
COPY --from=production-dependencies /app/node_modules ./node_modules

COPY --from=builder /app/dist ./dist
# Copy the compiled contracts package so runtime imports resolve
COPY --from=builder /app/packages/contracts/dist ./packages/contracts/dist

USER node

EXPOSE $PORT

ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "dist/main.js"]
