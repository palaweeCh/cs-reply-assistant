# API server image. Build context: repository root.
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY shared/ shared/
COPY server/package.json server/package-lock.json server/
RUN npm --prefix server ci
COPY server/ server/
RUN npm --prefix server run build && npm --prefix server prune --omit=dev

# Bake the embedding models into the image so the container never downloads at runtime.
FROM build AS models
COPY deploy/download-models.mjs server/download-models.mjs
RUN cd server && node download-models.mjs /app/.model-cache

FROM node:22-bookworm-slim
ENV NODE_ENV=production \
    PORT=4000 \
    MODEL_CACHE_DIR=/app/.model-cache \
    DATA_DIR=/app/data
WORKDIR /app/server
COPY --from=build /app/server/package.json ./
COPY --from=build /app/server/node_modules ./node_modules
COPY --from=build /app/server/dist ./dist
COPY --from=models /app/.model-cache /app/.model-cache
COPY data/ /app/data/
USER node
EXPOSE 4000
CMD ["sh", "-c", "node dist/migrate.js && node dist/main.js"]
