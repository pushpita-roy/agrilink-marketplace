FROM node:22-alpine AS frontend-build

WORKDIR /build/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM node:22-alpine AS app

WORKDIR /app/backend
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev
COPY backend/ ./
COPY agrilink_database_schema.sql /app/agrilink_database_schema.sql
COPY --from=frontend-build /build/frontend/dist /app/frontend/dist

ENV NODE_ENV=production
EXPOSE 5000
CMD ["sh", "-c", "npm run db:init && node scripts/seed_product_images.js && npm start"]
