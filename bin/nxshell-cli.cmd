@echo off
setlocal
set "APP_ROOT=%~dp0.."
set "CLI_ENTRY=%APP_ROOT%\cli\nxshell-cli.js"
if exist "%APP_ROOT%\..\..\NxShell.exe" (
  set "ELECTRON_RUN_AS_NODE=1"
  "%APP_ROOT%\..\..\NxShell.exe" "%CLI_ENTRY%" %*
  exit /b %ERRORLEVEL%
)
where node >nul 2>nul
if %ERRORLEVEL%==0 (
  node "%CLI_ENTRY%" %*
  exit /b %ERRORLEVEL%
)
echo nxshell-cli: cannot locate Node.js or the NxShell app runtime 1>&2
exit /b 1
