# Built from the repository root: docker build -f agent/Dockerfile .
FROM node:22-alpine AS build
WORKDIR /kit
COPY package.json package-lock.json tsconfig.json ./
COPY src ./src
RUN npm ci --ignore-scripts && npm run build && npm pack --ignore-scripts
WORKDIR /kit/agent
COPY agent/package.json agent/package-lock.json agent/tsconfig.json agent/register.js ./
COPY agent/src ./src
RUN npm ci && npm run build && npm prune --omit=dev \
  && find node_modules -type f \( -name '*.map' -o -name '*.d.ts' -o -name '*.md' \) -delete \
  && mkdir /autoinstrumentation && cp -r package.json register.js dist node_modules /autoinstrumentation/ \
  && cp register.js /autoinstrumentation/autoinstrumentation.js \
  && chmod -R a+rX /autoinstrumentation

# The OpenTelemetry Operator runs `cp` from this image as an init container and requires autoinstrumentation.js.
FROM busybox:1.37
COPY --from=build /autoinstrumentation /autoinstrumentation
USER 65532:65532
