# Built from agent/test: docker build -f cluster/Dockerfile --target <service> .
FROM node:20-alpine AS services
WORKDIR /app
COPY cluster/services ./
RUN npm install --omit=dev --no-audit --no-fund

FROM node:20-alpine AS checkout
WORKDIR /app
COPY --from=services /app ./
CMD ["node", "checkout.js"]

FROM gcr.io/distroless/nodejs20-debian12:nonroot AS worker
WORKDIR /app
COPY --from=services /app ./
CMD ["worker.js"]

FROM node:20-alpine AS ledger
WORKDIR /app
COPY apps/fastify3/package.json apps/fastify3/server.js ./
RUN npm install --omit=dev --no-audit --no-fund
CMD ["npm", "run", "start"]

FROM node:20-alpine AS legacy
WORKDIR /app
COPY apps/old-kit/package.json apps/old-kit/server.js apps/old-kit/instrumentation.js ./
RUN npm install --omit=dev --no-audit --no-fund
CMD ["npm", "run", "start"]
