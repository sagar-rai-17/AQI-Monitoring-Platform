import asyncio
import websockets
import json
import random
import numpy as np
from scipy.spatial.distance import cdist
from datetime import datetime, timezone

# Base Coordinates
BASE_LAT = 29.8649
BASE_LNG = 77.8966
MG_LAT = 29.8690
MG_LNG = 77.8955

# Initial state 
drones_state = {
    "DRONE-01": {"lat": BASE_LAT + 0.0001, "lng": BASE_LNG - 0.0006, "aqi": 45, "status": "ACTIVE"},
    "DRONE-02": {"lat": BASE_LAT + 0.0026, "lng": BASE_LNG - 0.0046, "aqi": 115, "status": "ACTIVE"},
    "DRONE-03": {"lat": MG_LAT, "lng": MG_LNG, "aqi": 130, "status": "ACTIVE"} 
}

def drift_drones():
    """Applies movement and AQI fluctuation."""
    for drone_id in ["DRONE-01", "DRONE-02"]:
        drones_state[drone_id]["lat"] += random.uniform(-0.0002, 0.0002)
        drones_state[drone_id]["lng"] += random.uniform(-0.0002, 0.0002)
        drones_state[drone_id]["aqi"] = max(0, min(500, drones_state[drone_id]["aqi"] + random.randint(-2, 2)))

    # DRONE-03: Hover Strategy (Main Gate Anchor)
    drones_state["DRONE-03"]["lat"] = MG_LAT + random.uniform(-0.0001, 0.0001)
    drones_state["DRONE-03"]["lng"] = MG_LNG + random.uniform(-0.0001, 0.0001)
    current_aqi = drones_state["DRONE-03"]["aqi"]
    drones_state["DRONE-03"]["aqi"] = max(110, min(150, current_aqi + random.randint(-4, 4)))

def generate_heatmap_data():
    """Calculates Gaussian RBF heatmap data for Leaflet."""
    # 1. Define grid boundaries based on drone locations
    lats = [d['lat'] for d in drones_state.values()]
    lngs = [d['lng'] for d in drones_state.values()]
    
    # Create a bounding box slightly larger than the drones' spread
    min_lat, max_lat = min(lats) - 0.003, max(lats) + 0.003
    min_lng, max_lng = min(lngs) - 0.003, max(lngs) + 0.003
    
    # 2. Generate a 30x30 coordinate grid over the area
    grid_lat, grid_lng = np.mgrid[min_lat:max_lat:30j, min_lng:max_lng:30j]
    grid_points = np.vstack((grid_lat.ravel(), grid_lng.ravel())).T
    
    drone_points = np.array([[d['lat'], d['lng']] for d in drones_state.values()])
    drone_aqis = np.array([d['aqi'] for d in drones_state.values()])
    
    # 3. Calculate distances from every grid point to every drone
    distances = cdist(grid_points, drone_points)
    
    # 4. Apply Gaussian decay
    # sigma = 0.001 degrees is roughly 100 meters of spread before fading
    sigma = 0.001 
    weights = np.exp(-(distances**2) / (2 * sigma**2))
    
    # 5. Calculate final heat at each grid point
    heat_values = np.dot(weights, drone_aqis)
    
    # 6. Normalize for Leaflet (scale to 0.0 - 1.0)
    # Assuming an AQI of 150 represents maximum visual intensity (1.0)
    normalized_heat = np.clip(heat_values / 150.0, 0.0, 1.0)
    
    # 7. Format payload and drop invisible points to save bandwidth
    heatmap_payload = []
    for i in range(len(grid_points)):
        if normalized_heat[i] > 0.05:  # Let the edges fade to total black/transparent
            # Leaflet expects: [lat, lng, intensity]
            heatmap_payload.append([grid_points[i][0], grid_points[i][1], round(float(normalized_heat[i]), 3)])
            
    return heatmap_payload

async def stream_telemetry():
    uri = "ws://localhost:8000/ws/telemetry"
    
    while True:
        try:
            async with websockets.connect(uri) as websocket:
                print(f"Connected to {uri}. Streaming Drones + Heatmap...")
                while True:
                    drift_drones()
                    heatmap_data = generate_heatmap_data()
                    
                    # Construct JSON payload with BOTH drones and heatmap data
                    payload = {
                        "timestamp": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                        "drones": drones_state,
                        "heatmap": heatmap_data  # Array of [lat, lng, intensity]
                    }
                    
                    await websocket.send(json.dumps(payload))
                    print(f"Broadcasted {len(heatmap_data)} heat points at {payload['timestamp']}")
                    
                    await asyncio.sleep(1.0) 
        
        except ConnectionRefusedError:
            print("Server not ready. Retrying...")
            await asyncio.sleep(2)
        except websockets.exceptions.ConnectionClosed:
            print("Connection lost. Reconnecting...")
            await asyncio.sleep(2)

if __name__ == "__main__":
    asyncio.run(stream_telemetry())