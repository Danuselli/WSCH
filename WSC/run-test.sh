#!/bin/bash
cd "/c/Users/Danuselli/Documents/WSCH/WSC"

echo "Building project..."
npx tsc
npx ts-node scripts/copy-renderer.mjs

echo "Log file will be at: /c/Users/Danuselli/Documents/WSCH/WSC/wsch-debug.log"
echo "Starting Electron app..."

# Remove old log first
rm -f wsch-debug.log

# Use electron command properly
./node_modules/.bin/electron . &
APP_PID=$!

# Wait for app
sleep 8

# Kill the app
kill $APP_PID 2>/dev/null || true

# Show log
echo ""
echo "=== DEBUG LOG ==="
if [ -f wsch-debug.log ]; then
  cat wsch-debug.log
else
  echo "ERROR: Log file was not created!"
fi
