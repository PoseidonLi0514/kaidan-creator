@echo off
REM Kaidan Creator 本地一键启动：前端 5173 + 后端 8000
setlocal
cd /d "%~dp0.."

if not exist "backend\.venv\Scripts\python.exe" (
  echo [1/3] 创建后端虚拟环境...
  python -m venv backend\.venv || goto :err
  backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt || goto :err
)

if not exist "frontend\node_modules" (
  echo [2/3] 安装前端依赖...
  pushd frontend && call npm install && popd || goto :err
)

echo [3/3] 启动后端 (8000) 与前端 (5173)...
start "kaidan-backend" cmd /k "cd /d %CD%\backend && .venv\Scripts\python.exe -m uvicorn main:app --reload --port 8000"
start "kaidan-frontend" cmd /k "cd /d %CD%\frontend && npm run dev"
echo.
echo 后端: http://127.0.0.1:8000/api/health
echo 前端: http://localhost:5173/kaidan-creator/
goto :eof

:err
echo.
echo 启动失败，请检查上方错误信息。
exit /b 1
