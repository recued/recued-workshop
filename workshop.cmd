@echo off
setlocal DisableDelayedExpansion
rem The installer puts Node here only if this computer has no suitable Node.js.
set "runtime=%~dp0runtime\node.exe"
if not exist "%runtime%" for %%N in (node.exe) do set "runtime=%%~$PATH:N"
if not defined runtime (
  echo Workshop needs Node.js 24.x. Run the Workshop installer again. 1>&2
  exit /b 1
)
set "action="
if /i "%~1"=="manager" set "action=--manager"
if /i "%~1"=="setup" set "action=--setup"
if /i "%~1"=="stop" set "action=--stop"
if "%~1"=="" goto run
if /i "%~1"=="start" goto run
if defined action goto run
echo Use workshop.cmd start, workshop.cmd manager, workshop.cmd setup or workshop.cmd stop. 1>&2
exit /b 1
:run
"%runtime%" "%~dp0app\server\main.mjs" %action%
exit /b %errorlevel%
