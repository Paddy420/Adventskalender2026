FROM node:26.12.1-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build
RUN npm prune --omit=dev

FROM node:26.12.1-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV TZ=Europe/Berlin
ENV PORT=3000
ENV HOST=0.0.0.0
ENV PROTOCOL_HEADER=x-forwarded-proto
ENV HOST_HEADER=x-forwarded-host
ENV BODY_SIZE_LIMIT=25M
ENV DATA_DIR=/app/data

COPY package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/build ./build

RUN mkdir -p /app/data

EXPOSE 3000

CMD ["node", "build/index.js"]
