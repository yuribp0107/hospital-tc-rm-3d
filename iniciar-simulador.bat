@echo off
cd /d "%~dp0"
echo Iniciando Hospital TC Bloques en http://localhost:8081 ...
start "" http://localhost:8081
python -m http.server 8081 --bind 0.0.0.0
