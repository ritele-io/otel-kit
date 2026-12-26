# Built from the repository root: docker build -f agent/Dockerfile .
FROM node:22-alpine@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400 AS build
WORKDIR /kit
COPY package.json package-lock.json tsconfig.json README.md LICENSE ./
COPY src ./src
RUN npm ci --ignore-scripts && npm run build && npm pack --ignore-scripts
WORKDIR /kit/agent
# Every pod copies these files as it starts, so what the agent never loads is removed: maps, types, ES builds.
COPY agent/package.json agent/package-lock.json agent/tsconfig.json agent/register.js ./
COPY agent/src ./src
RUN npm ci --ignore-scripts && npm run build && npm prune --ignore-scripts --omit=dev \
  && find node_modules -type f \( -name '*.map' -o -name '*.d.ts' -o -name '*.md' \) -delete \
  && find node_modules -type d \( -path '*/build/esm' -o -path '*/build/esnext' \) -prune -exec rm -rf {} + \
  && mkdir /autoinstrumentation && cp -r package.json register.js dist node_modules /autoinstrumentation/ \
  && cp register.js /autoinstrumentation/autoinstrumentation.js \
  && chmod -R a+rX /autoinstrumentation

# The OpenTelemetry Operator runs `cp` from this image as an init container and requires autoinstrumentation.js.
FROM busybox:1.37@sha256:5b0da975d434fb4475a57a353c505122dffbe8b066b7414a3a4391e20bc41028
COPY --from=build /autoinstrumentation /autoinstrumentation
# A uid services do not run as, so none can rewrite the agent copied into its pod.
USER 10001:10001
