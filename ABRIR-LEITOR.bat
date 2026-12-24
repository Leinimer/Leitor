@echo off
setlocal
title Leitor - Atualizar e Abrir
cd /d "%~dp0"

echo.
echo  LEITOR - ATUALIZAR E ABRIR
echo  Este atalho sincroniza a branch main e inicia o app Tauri.
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo ERRO: Node.js nao encontrado.
  echo Instale Node.js 20 ou superior: https://nodejs.org/
  goto :end
)

node scripts\start-leitor.mjs

:end
echo.
echo Processo finalizado. Pressione qualquer tecla para fechar esta janela.
pause >nul
endlocal
