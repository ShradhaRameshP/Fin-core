FROM node:22-bookworm-slim
WORKDIR /app
COPY package*.json ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
RUN npm ci --workspace backend --omit=dev
COPY backend/src backend/src
COPY docs/openapi.json docs/openapi.json
ENV NODE_ENV=production PORT=4000
USER node
EXPOSE 4000
CMD ["node","backend/src/server.js"]
