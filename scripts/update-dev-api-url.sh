#!/usr/bin/env bash
# Update the ignored frontend/.env API host to the development machine's
# current LAN address. iOS Simulator traffic cannot use the host's localhost.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
env_file="$root/frontend/.env"

lan_ip="$(ipconfig getifaddr en0 2>/dev/null || true)"
if [ -z "$lan_ip" ]; then
  lan_ip="$(ip route get 1 2>/dev/null | awk '{for (i=1; i<=NF; i++) if ($i=="src") {print $(i+1); exit}}' || true)"
fi
if [ -z "$lan_ip" ]; then
  echo "Could not resolve a LAN address; set EXPO_PUBLIC_API_URL manually." >&2
  exit 1
fi

url="http://${lan_ip}:8000/api"
if [ ! -f "$env_file" ]; then
  printf 'EXPO_PUBLIC_API_URL=%s\n' "$url" > "$env_file"
else
  if grep -q '^EXPO_PUBLIC_API_URL=' "$env_file"; then
    tmp="$(mktemp)"
    awk -v replacement="EXPO_PUBLIC_API_URL=$url" \
      '/^EXPO_PUBLIC_API_URL=/ { print replacement; next } { print }' "$env_file" > "$tmp"
    cat "$tmp" > "$env_file"
    rm -f "$tmp"
  else
    printf 'EXPO_PUBLIC_API_URL=%s\n' "$url" >> "$env_file"
  fi
fi
chmod 600 "$env_file"
printf 'EXPO_PUBLIC_API_URL=%s\n' "$url"
