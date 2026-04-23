#!/bin/bash
# infra/nginx/renew-certs.sh
# Run via cron: 0 0 1 * * /opt/asm/infra/nginx/renew-certs.sh

set -e

DOMAIN="yourdomain.com"
EMAIL="admin@yourdomain.com"
COMPOSE_FILE="/opt/asm/infra/docker/docker-compose.yml"

echo "[$(date)] Running cert renewal..."

docker run --rm \
  -v certbot_data:/etc/letsencrypt \
  -v certbot_www:/var/www/certbot \
  certbot/certbot renew --quiet

echo "[$(date)] Reloading nginx..."
docker-compose -f "$COMPOSE_FILE" exec nginx nginx -s reload

echo "[$(date)] Done."
