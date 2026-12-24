@echo off
setlocal
cd /d "%~dp0"
set "GARDEN_NODE=node"
where node.exe >nul 2>nul
if errorlevel 1 set "GARDEN_NODE=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
if not exist "node_modules\tsx\dist\cli.mjs" (
  echo Please install Node.js 24, then run npm install in this folder first.
  pause
  exit /b 1
)
if not exist ".env" (
  "%GARDEN_NODE%" --import tsx server/setup.ts
  if errorlevel 1 goto failed
)
if not exist "public\index.html" (
  "%GARDEN_NODE%" node_modules/vite/bin/vite.js build
  if errorlevel 1 goto failed
)
echo.
echo Chapter 23: http://localhost:3000
echo Anniversary: http://localhost:3000/anniversary
echo Local preview lets you choose a character. Remote players need their role code.
echo Keep this window open while you use the garden. Press Ctrl+C to stop.
echo.
"%GARDEN_NODE%" --import tsx server/index.ts
if errorlevel 1 goto failed
exit /b 0
:failed
echo.
echo The garden could not start. If it is already open, use http://localhost:3000.
pause
exit /b 1
