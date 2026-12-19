# Install only the API's runtime dependencies in a build stage.
FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package*.json ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
RUN npm ci --workspace backend --omit=dev
COPY backend/src backend/src
COPY docs/openapi.json docs/openapi.json

# Runtime has Node.js and its dependencies, but no npm or shell.
FROM gcr.io/distroless/nodejs22-debian13:nonroot
WORKDIR /app
COPY --from=deps --chown=65532:65532 /app/node_modules ./node_modules
COPY --from=deps --chown=65532:65532 /app/backend ./backend
COPY --from=deps --chown=65532:65532 /app/docs/openapi.json ./docs/openapi.json
ENV NODE_ENV=production PORT=4000
USER 65532:65532
EXPOSE 4000
ENTRYPOINT ["/nodejs/bin/node"]
CMD ["backend/src/server.js"]
