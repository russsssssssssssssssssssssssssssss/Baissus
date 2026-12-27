@echo off
cd /d "%~dp0"
if errorlevel 1 (
  echo Pasta nao encontrada. Confira o caminho no arquivo.
  pause
  exit /b 1
)
if not exist package.json (
  echo package.json nao encontrado. Coloque este arquivo dentro da pasta do Baissus, ao lado do package.json.
  pause
  exit /b 1
)
if exist .env (
  echo Existe um arquivo .env nesta pasta. Apague ou mova antes de enviar.
  pause
  exit /b 1
)
git --version >nul 2>&1
if errorlevel 1 (
  echo Git nao instalado. Instale em https://git-scm.com e rode de novo.
  pause
  exit /b 1
)
set /p REPO=Cole o endereco do repositorio (botao verde Code, aba HTTPS) e tecle Enter: 
if "%REPO%"=="" (
  echo Endereco vazio.
  pause
  exit /b 1
)
git init
git add .
git commit -m "Baissus"
git branch -M main
git remote remove origin >nul 2>&1
git remote add origin "%REPO%"
git push -u origin main --force
echo.
echo Concluido. Se apareceu erro acima, copie o texto e envie no chat.
pause
