@echo off
setlocal
set "APP_DIR=%~dp0"
set "INDEX_HTML=%APP_DIR%index.html"
set "APP_URL=file:///%INDEX_HTML:\=/%"

:: Tenta l'avvio come finestra app desktop dedicata tramite Microsoft Edge o Google Chrome
set "EDGE1=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
set "EDGE2=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
set "CHROME1=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
set "CHROME2=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"

if exist "%EDGE1%" (
  start "" "%EDGE1%" --app="%APP_URL%" --window-size=1360,860
  exit /b 0
)
if exist "%EDGE2%" (
  start "" "%EDGE2%" --app="%APP_URL%" --window-size=1360,860
  exit /b 0
)
if exist "%CHROME1%" (
  start "" "%CHROME1%" --app="%APP_URL%" --window-size=1360,860
  exit /b 0
)
if exist "%CHROME2%" (
  start "" "%CHROME2%" --app="%APP_URL%" --window-size=1360,860
  exit /b 0
)

:: Fallback: apre con il browser predefinito di sistema
start "" "%INDEX_HTML%"
exit /b 0
