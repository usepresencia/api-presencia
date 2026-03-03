#!/bin/sh
set -e

if [ -z "$DATABASE_URL" ]; then
  echo "DATABASE_URL is not set"
  exit 1
fi

echo "Generating Prisma client..."
npx prisma generate

if [ "$NODE_ENV" = "production" ]; then
  echo "Running migrations (deploy)..."
  npx prisma migrate deploy
else
  echo "Syncing database (dev)..."
  npx prisma migrate dev
fi

echo "Starting app..."
if command -v su-exec >/dev/null 2>&1; then
  exec su-exec nestjs:nodejs "$@"
else
  exec "$@"
fi
