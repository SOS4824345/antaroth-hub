#!/bin/sh

if ! command -v python3 >/dev/null 2>&1; then
  printf '%s\n' 'Python 3 é necessário para iniciar o servidor local.' >&2
  exit 1
fi

project_dir=$(python3 -c 'from pathlib import Path; import sys; print(Path(sys.argv[1]).resolve().parent)' "$0") || exit 1
printf '%s\n' 'As Torres de Antaroth · http://127.0.0.1:8080/' 'Use Ctrl+C para encerrar.'
exec python3 -m http.server 8080 --bind 127.0.0.1 --directory "$project_dir"
