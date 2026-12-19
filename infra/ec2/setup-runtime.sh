#!/usr/bin/env bash
set -euo pipefail
umask 077

directory=${1:-/opt/talentpulse-ec2/runtime}
domain=${2:?Usage: bash setup-runtime.sh NEW_RUNTIME_DIRECTORY DOMAIN_OR_smoke [AWS_REGION]}
if [[ "$domain" == smoke ]]; then
  site_address=http://127.0.0.1
  site_origin=http://127.0.0.1:18080
elif [[ "$domain" =~ ^[a-z0-9]([a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}$ ]]; then
  site_address=$domain
  site_origin=https://$domain
else
  printf 'Expected a public DNS hostname.\n' >&2
  exit 1
fi
region=${3:-}
if [[ "$domain" != smoke && ! "$region" =~ ^[a-z]{2}(-[a-z0-9]+)+-[0-9]+$ ]]; then
  printf 'Provide a valid AWS_REGION for Bedrock.\n' >&2
  exit 1
fi

# Refuse any existing directory: regenerating the passwords would break live data.
mkdir -m 0700 "$directory"
cd "$directory"
db_password=$(openssl rand -hex 32)
valkey_password=$(openssl rand -hex 32)
printf '%s' "$db_password" > db-password
printf '%s' "$valkey_password" > valkey-password
printf 'appendonly yes\nrequirepass %s\n' "$valkey_password" > valkey.conf

openssl req -x509 -newkey rsa:3072 -nodes -days 825 -subj /CN=postgres \
  -addext 'subjectAltName=DNS:postgres' -keyout db.key -out db.crt 2>/dev/null
openssl req -x509 -newkey rsa:3072 -nodes -days 825 -subj /CN=ai-service \
  -addext 'subjectAltName=DNS:ai-service,DNS:localhost' -keyout ai.key -out ai.crt 2>/dev/null
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -out service.jwt.key 2>/dev/null
openssl pkey -in service.jwt.key -pubout -out service.jwt.pub

dotenv_pem() {
  awk 'NR > 1 { printf "\\n" } { printf "%s", $0 }' "$1"
}

printf 'SITE_ADDRESS=%s\nSITE_ORIGIN=%s\n' "$site_address" "$site_origin" > site.env
{
  printf 'DB_PASSWORD=%s\nREDIS_PASSWORD=%s\n' "$db_password" "$valkey_password"
  printf 'JWT_SECRET=%s\nJWT_REFRESH_SECRET=%s\n' "$(openssl rand -hex 32)" "$(openssl rand -hex 32)"
  printf '%s\n' JWT_EXPIRES_IN=1d JWT_REFRESH_EXPIRES_IN=7d
  printf 'GOOGLE_CALLBACK_URL=%s/api/v1/auth/google/callback\n' "$site_origin"
  printf 'AI_SERVICE_JWT_PRIVATE_KEY="%s"\n' "$(dotenv_pem service.jwt.key)"
  if [[ "$domain" == smoke ]]; then
    printf '%s\n' GOOGLE_CLIENT_ID=unused-smoke-client GOOGLE_CLIENT_SECRET=unused-smoke-secret
    printf 'AI_JOB_INDEX_REPRESENTATION_VERSION=smoke-v1\n'
  else
    printf 'AI_JOB_INDEX_REPRESENTATION_VERSION=ec2-cohere-embed-v4-kimi-k3.1-v1\n'
  fi
} > backend.env

{
  printf 'AI_JWT_PUBLIC_KEY="%s"\n' "$(dotenv_pem service.jwt.pub)"
  if [[ "$domain" == smoke ]]; then
    printf '%s\n' AI_ENVIRONMENT=local AI_EMBEDDING_PROVIDER=deterministic AI_GENERATION_PROVIDER=deterministic \
      AI_QDRANT_COLLECTION=jobs_smoke AI_QDRANT_ALIAS=jobs_current_smoke AI_QDRANT_INDEX_VERSION=smoke-v1
  else
    printf '%s\n' AI_ENVIRONMENT=ec2 AI_EMBEDDING_PROVIDER=cohere AI_GENERATION_PROVIDER=bedrock \
      AI_COHERE_MODEL=global.cohere.embed-v4:0 AI_COHERE_DIMENSIONS=1536 \
      AI_BEDROCK_MODEL=global.moonshotai.kimi-k3.1 AI_BEDROCK_REGION="$region" \
      AI_QDRANT_COLLECTION=jobs_cohere_v4_1536_ec2_v1 AI_QDRANT_ALIAS=jobs_current_ec2 AI_QDRANT_INDEX_VERSION=ec2-cohere-embed-v4-kimi-k3.1-v1
  fi
} > ai.env

if [[ "$domain" == smoke ]]; then
  printf '%s\n' HTTP_BIND=127.0.0.1:18080 HTTPS_BIND=127.0.0.1:18443 COOKIE_SECURE=false >> site.env
fi

# Non-root containers read their individual bind mounts; host directory stays 0700.
chmod 0444 db.crt ai.crt ai.key valkey.conf valkey-password
rm service.jwt.key service.jwt.pub
