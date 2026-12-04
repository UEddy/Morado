#!/usr/bin/env bash
# Fails if any tracked file contains U+2013 (en dash) or U+2014 (em dash).
set -euo pipefail
en=$(printf '\xe2\x80\x93')
em=$(printf '\xe2\x80\x94')
if git grep -n -I -e "$en" -e "$em" -- . ; then
  echo "Found U+2013 or U+2014. Replace with plain words, a comma, a colon or a hyphen." >&2
  exit 1
fi
echo "No en or em dashes found."
