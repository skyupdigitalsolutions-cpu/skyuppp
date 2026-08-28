FROM node:20-alpine

# pdfkit needs fontconfig for its built-in AFM fonts on Alpine
RUN apk add --no-cache fontconfig ttf-dejavu tini

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY src ./src

RUN mkdir -p /data/invoices && chown -R node:node /data /app
USER node

ENV NODE_ENV=production PORT=8080 INVOICE_DIR=/data/invoices
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8080/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "src/index.js"]
