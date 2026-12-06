@echo off
title Flexoflow Smart Center
cd /d "%~dp0"
if not exist .env (
  copy .env.example .env >nul
  echo File .env dibuat. Silakan edit ADMIN_EMAIL, ADMIN_PASSWORD, dan JWT_SECRET terlebih dahulu.
  notepad .env
  pause
  exit /b
)
if not exist node_modules (
  echo Menginstall dependency Flexoflow...
  npm install
  if errorlevel 1 pause & exit /b 1
)
npm start
pause
