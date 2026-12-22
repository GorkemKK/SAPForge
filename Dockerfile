FROM node:24-alpine AS builder
WORKDIR /app

# Copy package manifests first for layer caching
COPY shared ./shared
COPY erp-template/client/package*.json ./erp-template/client/
COPY portal/server/package*.json ./portal/server/
COPY portal/client/package*.json ./portal/client/

RUN npm --prefix erp-template/client install \
  && npm --prefix portal/server install \
  && npm --prefix portal/client install

# Copy application sources
COPY erp-template ./erp-template
COPY portal ./portal

# Build ERP client (outputs to erp-template/server/public), portal server, and portal client
RUN npm --prefix erp-template/client run build \
  && npm --prefix portal/server run build \
  && npm --prefix portal/client run build

FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3001

# Install only production dependencies for portal/server
COPY portal/server/package*.json ./portal/server/
RUN npm --prefix portal/server install --omit=dev && npm cache clean --force

# Copy built artifacts and zero-dependency ERP runtime template
COPY --from=builder /app/shared ./shared
COPY --from=builder /app/portal/server/dist ./portal/server/dist
COPY --from=builder /app/portal/client/dist ./portal/client/dist
COPY --from=builder /app/erp-template/server ./erp-template/server

# Remove dev/test files from runtime image
RUN rm -rf ./erp-template/server/test ./erp-template/server/package.json ./erp-template/server/data \
  && chown -R node:node /app

USER node

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3001) + '/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "portal/server/dist/portal/server/src/index.js"]
