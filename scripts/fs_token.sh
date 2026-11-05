#!/bin/sh
# Sets or clears the API bearer token from a shell on the Pod, for when the token is lost.
#
# Usage:
#   fs_token.sh set <token>   require `Authorization: Bearer <token>` for protected API calls
#   fs_token.sh clear         turn the token off again
#
# Talks to the loopback-only endpoint POST http://127.0.0.1:3000/api/internal/token, which answers 204.
# The token is never printed and is sent on curl's stdin, not its command line, so `ps` does not show it.
set -eu

TOKEN_URL="http://127.0.0.1:3000/api/internal/token"

usage() {
  echo "Usage: $0 set <token> | $0 clear" >&2
  exit 2
}

case "${1:-}" in
  set)
    if [ $# -ne 2 ] || [ -z "$2" ]; then
      usage
    fi
    # python3 escapes the token for JSON; it reads the token from stdin for the same reason as curl.
    body=$(printf '%s' "$2" | python3 -c 'import json, sys; print(json.dumps({"token": sys.stdin.read()}))')
    done_message="Token set. Protected API calls now need it."
    ;;
  clear)
    if [ $# -ne 1 ]; then
      usage
    fi
    body='{"token": null}'
    done_message="Token cleared. The API no longer asks for one."
    ;;
  *) usage ;;
esac

if ! status=$(printf '%s' "$body" | curl -sS --max-time 10 -o /dev/null -w '%{http_code}' -X POST \
  -H 'Content-Type: application/json' --data-binary @- "$TOKEN_URL"); then
  echo "Could not reach the server at $TOKEN_URL. Is free-sleep running?" >&2
  exit 1
fi
if [ "$status" != 204 ]; then
  echo "The server answered HTTP $status; the token was not changed." >&2
  exit 1
fi
echo "$done_message"
