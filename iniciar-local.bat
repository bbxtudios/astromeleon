@echo off
chcp 65001 >nul
title Astromeleon - Webs de ejemplo
cd /d "%~dp0"
node scripts\demos.mjs %*
pause
