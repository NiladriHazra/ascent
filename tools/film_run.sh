#!/bin/zsh
# Runs the film renderer in a throwaway headless Chrome (its own temporary profile) against the dev server.
#   tools/film_run.sh "cut=v2&fps=60"         or        tools/film_run.sh "stills=side:163,catch:440"
# Waits for tools/film/done.txt, or stops on a lost GPU context.
cd "${0:A:h}/.."
rm -f tools/film/done.txt tools/film/lost.txt
P=$(mktemp -d)
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --user-data-dir="$P" --window-size=1920,1080 \
  --use-angle=metal --enable-gpu --ignore-gpu-blocklist --enable-unsafe-swiftshader=false --disable-background-timer-throttling \
  --disable-renderer-backgrounding --autoplay-policy=no-user-gesture-required --no-first-run --no-default-browser-check \
  "http://127.0.0.1:5180/?film&pr=1&$1" >/dev/null 2>&1 &
C=$!
while [ ! -f tools/film/done.txt ] && [ ! -f tools/film/lost.txt ]; do sleep 2; done
kill $C 2>/dev/null; sleep 1; rm -rf "$P"
[ -f tools/film/lost.txt ] && { echo "LOST at $(cat tools/film/lost.txt)"; exit 1; }
echo "done $(cat tools/film/done.txt)"
