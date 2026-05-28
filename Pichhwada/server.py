import asyncio
from datetime import datetime
from typing import List
import uvicorn
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select, desc
from database import init_db, AsyncSessionLocal, DroneTelemetry

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/api/telemetry/history")
async def get_telemetry_history():
    async with AsyncSessionLocal() as session:
        stmt = select(DroneTelemetry).order_by(desc(DroneTelemetry.timestamp)).limit(200)
        result = await session.execute(stmt)
        records = result.scalars().all()
    records = list(reversed(records))
    history_map = {}
    
    for r in records:
        time_str = r.timestamp.strftime("%H:%M:%S")
        if time_str not in history_map:
            history_map[time_str] = {"time": time_str}
        history_map[time_str][r.drone_id] = r.aqi
    formatted_history = list(history_map.values())[-30:]

    return {"history": formatted_history}
latest_drones_state = {}

class ConnectionManager:
    def __init__(self):
        self.active_connections: List[WebSocket] = []

    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.append(websocket)

    def disconnect(self, websocket: WebSocket):
        if websocket in self.active_connections:
            self.active_connections.remove(websocket)

    async def broadcast(self, message: dict):
        for connection in self.active_connections:
            try:
                await connection.send_json(message)
            except Exception:
                pass

manager = ConnectionManager()

@app.on_event("startup")
async def on_startup():
    """Runs automatically when the server boots up to initialize Postgres tables."""
    await init_db()

async def save_telemetry_background(payload: dict):
    """
    Asynchronously extracts drone data and saves it to PostgreSQL.
    Runs entirely in the background without blocking the live broadcast loop.
    """
    try:
        timestamp_str = payload.get("timestamp", "").replace("Z", "+00:00")
        dt_timestamp = datetime.fromisoformat(timestamp_str)
        
        drones = payload.get("drones", {})
        records = []
        
        for drone_id, data in drones.items():
            record = DroneTelemetry(
                timestamp=dt_timestamp,
                drone_id=drone_id,
                lat=data.get("lat"),
                lng=data.get("lng"),
                aqi=data.get("aqi"),
                status=data.get("status")
            )
            records.append(record)

        if records:
            async with AsyncSessionLocal() as session:
                session.add_all(records)
                await session.commit()
                
    except Exception as e:
        print(f"⚠️ Background DB Write Exception: {e}")

@app.websocket("/ws/telemetry")
async def websocket_endpoint(websocket: WebSocket):
    """
    The master real-time pipe. Receives telemetry + heatmap data from the 
    simulator and flashes it to all connected React map screens.
    """
    global latest_drones_state
    await manager.connect(websocket)
    try:
        while True:
            data = await websocket.receive_json()
            if "drones" in data:
                latest_drones_state = data["drones"]
            async with asyncio.Lock():
                asyncio.create_task(save_telemetry_background(data))
            await manager.broadcast(data)
            
    except WebSocketDisconnect:
        manager.disconnect(websocket)
    except Exception as e:
        print(f"WebSocket Error: {e}")
        manager.disconnect(websocket)

@app.get("/api/heatmap")
async def get_heatmap_legacy():
    """Fallback REST endpoint for fetching the current drone states."""
    return {"drones": latest_drones_state}

if __name__ == "__main__":
    uvicorn.run("server:app", host="0.0.0.0", port=8000, reload=True)