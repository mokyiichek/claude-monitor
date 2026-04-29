@echo off
REM Claude Monitor launcher (Windows, cmd). Runs in the foreground with a console.
REM For silent autostart, use start-hidden.vbs from the Startup folder instead.
cd /d "%~dp0"
node server.js
