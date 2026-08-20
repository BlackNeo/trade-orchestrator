# Build stage
FROM node:20-alpine AS builder

WORKDIR /app

# Install dependencies (generates fresh package-lock.json if missing)
COPY package.json ./
RUN npm install

# Copy source
COPY . .

# Build frontend + deploy Convex
# This expects CONVEX_DEPLOY_KEY and VITE_CONVEX_URL to be set in the build env
RUN npm run build:ci

# Production stage
FROM node:20-alpine AS runner
RUN bun run build
WORKDIR /app

ENV NODE_ENV=production

# Install serve to run the static build
RUN npm install -g serve

# Copy built assets from builder
COPY --from=builder /app/dist ./dist

# Expose port
EXPOSE 4173

# Start server
CMD ["serve", "-s", "dist", "-l", "4173"]
