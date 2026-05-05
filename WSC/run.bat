@echo off
cd /d "%~dp0"
"c:\Program Files\nodejs\node.exe" "node_modules\typescript\bin\tsc" && "c:\Program Files\nodejs\node.exe" "scripts\copy-renderer.mjs" && "node_modules\electron\dist\electron.exe" .
pause
