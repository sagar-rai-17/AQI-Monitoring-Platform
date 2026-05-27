import React, { useRef, useState, useEffect } from 'react';
import { MapContainer, TileLayer, Marker, Tooltip, Circle } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import 'leaflet.heat';

const radarBlipIcon = new L.divIcon({
  className: 'custom-blip',
  html: `
    <div class="relative flex h-4 w-4 items-center justify-center">
      <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75"></span>
      <span class="relative inline-flex rounded-full h-2 w-2 bg-cyan-500 shadow-[0_0_10px_2px_rgba(34,211,238,0.8)]"></span>
    </div>
  `,
  iconSize: [16, 16],
  iconAnchor: [8, 8]
});

const droneBlipIcon = new L.divIcon({
  className: 'drone-target',
  html: `
    <div class="relative flex h-8 w-8 items-center justify-center">
      <div class="absolute w-full h-full border border-amber-500/60 rounded-full border-dashed animate-[spin_4s_linear_infinite]"></div>
      <div class="absolute w-5 h-1px bg-amber-400/80"></div>
      <div class="absolute h-5 w-1px bg-amber-400/80"></div>
      <div class="relative w-2 h-2 bg-amber-400 shadow-[0_0_12px_3px_rgba(251,191,36,0.9)] rotate-45"></div>
    </div>
  `,
  iconSize: [32, 32],
  iconAnchor: [16, 16]
});

function App() {
  const mapRef = useRef(null);
  
  // High-performance DOM refs (Bypasses React State)
  const droneMarkersRef = useRef({});
  const heatLayerRef = useRef(null);
  
  const [isConnected, setIsConnected] = useState(false);
  const [currentTime, setCurrentTime] = useState(new Date());
  
  // React state ONLY for the text panel
  const [fleetStats, setFleetStats] = useState({});

  // Clock
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // --- UNIFIED WEBSOCKET PIPELINE ---
  useEffect(() => {
    const ws = new WebSocket('ws://localhost:8000/ws/telemetry');

    ws.onopen = () => setIsConnected(true);
    ws.onclose = () => setIsConnected(false);

    ws.onmessage = (event) => {
      const payload = JSON.parse(event.data);
      
      // Update UI Panel
      if (payload.drones) setFleetStats(payload.drones);

      const map = mapRef.current;
      if (!map) return;

      // 1. Mutate Drone Positions
      if (payload.drones) {
        Object.entries(payload.drones).forEach(([droneId, data]) => {
          if (!droneMarkersRef.current[droneId]) {
            const marker = L.marker([data.lat, data.lng], { icon: droneBlipIcon }).addTo(map);
            marker.bindTooltip(droneId, {
              permanent: true,
              direction: "top",
              offset: [0, -10],
              className: "text-amber-200 font-bold text-[11px] tracking-widest drop-shadow-[0_0_3px_rgba(251,191,36,0.8)]"
            });
            droneMarkersRef.current[droneId] = marker;
          } else {
            droneMarkersRef.current[droneId].setLatLng([data.lat, data.lng]);
          }
        });
      }

      // 2. Mutate Heatmap Canvas (The Fix)
      if (payload.heatmap && payload.heatmap.length > 0) {
        if (!heatLayerRef.current) {
          // Initialize layer if it doesn't exist
          heatLayerRef.current = L.heatLayer(payload.heatmap, {
            radius: 20,
            blur: 35,
            maxZoom: 15,
            max: 1.0,
            minOpacity: 0.0, // Ensures total fade out
            gradient: {
              0.4: '#10b981', // Emerald
              0.6: '#eab308', // Yellow
              0.8: '#f97316', // Orange
              1.0: '#ef4444'  // Red
            }
          }).addTo(map);
        } else {
          // Lightning-fast array swap without recreating the layer
          heatLayerRef.current.setLatLngs(payload.heatmap);
        }
      }
    };

    return () => {
      ws.close();
      // Cleanup all layers to prevent memory leaks on unmount
      Object.values(droneMarkersRef.current).forEach(marker => marker.remove());
      droneMarkersRef.current = {};
      if (heatLayerRef.current) {
        heatLayerRef.current.remove();
        heatLayerRef.current = null;
      }
    };
  }, []);

  const campusLocations = [
    { name: "JAMES THOMSON BLDG", coords: [29.8649, 77.8966] },
    { name: "PHYSICS DEPT", coords: [29.8665, 77.8940] },
    { name: "JAWAHAR BHAWAN", coords: [29.8615, 77.9025] },
    { name: "CAUTLEY BHAWAN", coords: [29.8655, 77.9015] },
    { name: "MAIN GATE", coords: [29.8690, 77.8955] }
  ];

  const getAqiColor = (aqi) => {
    if (aqi <= 50) return "text-green-400";
    if (aqi <= 100) return "text-yellow-400";
    return "text-red-500 shadow-red-500/50";
  };

  return (
    <div className="h-screen w-screen bg-[#0a0a0a] text-cyan-400 font-mono relative overflow-hidden">
      
      <style>{`
        .leaflet-tooltip {
          background: transparent !important;
          border: none !important;
          box-shadow: none !important;
          text-shadow: 
            0 0 5px rgba(255, 255, 255, 0.9),
            0 0 10px rgba(255, 255, 255, 0.5),
            0 0 15px rgba(34, 211, 238, 0.3) !important;
        }
        .leaflet-tooltip-top:before,
        .leaflet-tooltip-bottom:before,
        .leaflet-tooltip-left:before,
        .leaflet-tooltip-right:before {
          display: none !important;
        }
      `}</style>

      {/* HEADER */}
      <div className="absolute top-4 left-4 z-1000 bg-black/40 backdrop-blur-md border border-cyan-500/50 p-4 shadow-[0_0_15px_rgba(34,211,238,0.1)]">
        <h1 className="text-sm font-bold flex items-center gap-2 tracking-widest text-cyan-300">
          <div className={`w-2 h-2 rounded-full ${isConnected ? 'bg-cyan-400 animate-pulse' : 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.8)]'}`} />
          SYSTEM: {isConnected ? 'TELEMETRY ACTIVE' : 'OFFLINE'}
        </h1>
        <p className="text-xs text-cyan-600/80 mt-2 tracking-wider">
          {currentTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })} HRS | {currentTime.toLocaleDateString()}
        </p>
        <p className="text-[10px] text-cyan-700 mt-1 tracking-widest">TARGET_ZONE: IIT_ROORKEE</p>
      </div>

      {/* DYNAMIC STATS PANEL */}
      <div className="absolute bottom-4 left-4 z-1000 bg-black/40 backdrop-blur-md border border-cyan-500/50 p-3 w-64 shadow-[0_0_15px_rgba(34,211,238,0.1)] flex flex-col">
        <h2 className="text-[9px] tracking-widest font-bold border-b border-cyan-500/50 pb-1.5 m-0 leading-none text-cyan-500">
          UAV FLEET STATUS
        </h2>
        <div className="flex flex-col gap-1.5 mt-2 text-[9px] text-cyan-300 tracking-wider leading-none">
          {['DRONE-01', 'DRONE-02', 'DRONE-03'].map((id) => {
            const stat = fleetStats[id];
            return (
              <p key={id} className="flex justify-between items-center m-0">
                <span>{id}</span> 
                {stat ? (
                  <span className={`font-bold ${getAqiColor(stat.aqi)}`}>
                    [ {stat.status} | AQI: {Math.round(stat.aqi)} ]
                  </span>
                ) : (
                  <span className="text-red-400/80">[ STANDBY ]</span>
                )}
              </p>
            );
          })}
        </div>
      </div>

      {/* LEGEND */}
      <div className="absolute bottom-4 right-4 z-1000 bg-black/40 backdrop-blur-md border border-cyan-500/50 p-3 shadow-[0_0_15px_rgba(34,211,238,0.1)]">
        <p className="text-[9px] tracking-widest font-bold mb-3 text-cyan-500 border-b border-cyan-500/50 pb-1">AQI INDEX (µg/m³)</p>
        <div className="space-y-2">
          <div className="flex items-center gap-3"><div className="w-2 h-2 bg-green-500 shadow-[0_0_5px_#22c55e]"></div><span className="text-[9px] tracking-wider text-cyan-100">000-050 (NOMINAL)</span></div>
          <div className="flex items-center gap-3"><div className="w-2 h-2 bg-yellow-500 shadow-[0_0_5px_#eab308]"></div><span className="text-[9px] tracking-wider text-cyan-100">051-100 (ELEVATED)</span></div>
          <div className="flex items-center gap-3"><div className="w-2 h-2 bg-red-500 shadow-[0_0_5px_#ef4444]"></div><span className="text-[9px] tracking-wider text-cyan-100">100+ (HAZARD)</span></div>
        </div>
      </div>

      {/* THE MAP */}
      <MapContainer center={[29.8649, 77.8966]} zoom={15} ref={mapRef} className="h-full w-full z-0 bg-[#0a0a0a]" zoomControl={false}>
        <TileLayer url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png" />

        {campusLocations.map((loc, index) => (
          <Marker key={index} position={loc.coords} icon={radarBlipIcon}>
            <Tooltip 
              permanent 
              direction="top" 
              offset={[0, -10]} 
              className="text-cyan-100 font-bold text-[11px] tracking-widest drop-shadow-[0_0_3px_rgba(255,255,255,0.7)]"
            >
              {loc.name}
            </Tooltip>
          </Marker>
        ))}

        <Circle 
          center={[29.8690, 77.8955]} 
          radius={60} 
          pathOptions={{ color: '#f97316', weight: 1, fillColor: '#f97316', fillOpacity: 0.1, dashArray: '4 4' }} 
        >
          <Tooltip 
            permanent 
            direction="bottom" 
            offset={[0, 8]} 
            className="text-orange-400 font-bold text-[10px] tracking-widest drop-shadow-[0_0_3px_rgba(249,115,22,0.8)]"
          >
            CRITICAL MONITORING ZONE
          </Tooltip>
        </Circle>
        
      </MapContainer>
    </div>
  );
}

export default App;