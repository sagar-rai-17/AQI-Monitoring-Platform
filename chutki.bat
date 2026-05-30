@echo off
title AQI Monitor Station Command Center
echo ===================================================
echo   INITIALIZING AQI MONITOR STATION...
echo ===================================================
echo.

echo [1/3] Booting FastAPI Backend Engine...
start "AQI API" cmd /k "cd Pichhwada && python server.py"

timeout /t 3 /nobreak > nul

echo [2/3] Initializing Drone Telemetry Simulator...
start "Drone Sim" cmd /k "cd Pichhwada && python drone_simulator.py"

echo [3/3] Launching React Map Dashboard...
start "AQI UI" cmd /k "cd mukhota && npm run dev"

echo.
echo ALL SYSTEMS GO! The AQI Monitor Station dashboard will be live at http://localhost:5173
pause