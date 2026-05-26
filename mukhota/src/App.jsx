import React, { useRef, useState, useEffect } from 'react';
import { MapContainer, TileLayer, Marker, Tooltip, Circle } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';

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

function App() {
  const mapRef = useRef(null);
  
  const [isConnected, setIsConnected] = useState(false);
  const [currentTime, setCurrentTime] = useState(new Date());

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const campusLocations = [
    { name: "JAMES THOMSON BLDG", coords: [29.8649, 77.8966] },
    { name: "PHYSICS DEPT", coords: [29.8665, 77.8940] },
    { name: "JAWAHAR BHAWAN", coords: [29.8615, 77.9025] },
    { name: "CAUTLEY BHAWAN", coords: [29.8655, 77.9015] },
    { name: "MAIN GATE", coords: [29.8690, 77.8955] }
  ];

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

      <div className="absolute top-4 left-4 z-[1000] bg-black/40 backdrop-blur-md border border-cyan-500/50 p-4 shadow-[0_0_15px_rgba(34,211,238,0.1)]">
        <h1 className="text-sm font-bold flex items-center gap-2 tracking-widest text-cyan-300">
          <div className={`w-2 h-2 rounded-full ${isConnected ? 'bg-cyan-400 animate-pulse' : 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.8)]'}`} />
          SYSTEM: {isConnected ? 'TELEMETRY ACTIVE' : 'OFFLINE'}
        </h1>
        <p className="text-xs text-cyan-600/80 mt-2 tracking-wider">
          {currentTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })} HRS | {currentTime.toLocaleDateString()}
        </p>
        <p className="text-[10px] text-cyan-700 mt-1 tracking-widest">Current Location: IIT Roorkee</p>
      </div>

      <div className="absolute bottom-4 left-4 z-[1000] bg-black/40 backdrop-blur-md border border-cyan-500/50 p-2.5 w-48 shadow-[0_0_15px_rgba(34,211,238,0.1)] flex flex-col">
        <h2 className="text-[9px] tracking-widest font-bold border-b border-cyan-500/50 pb-1 m-0 leading-none text-cyan-500">
          UAV FLEET STATUS
        </h2>
        <div className="flex flex-col gap-1 mt-1.5 text-[9px] text-cyan-300 tracking-wider leading-none">
          <p className="flex items-center gap-4 m-0"><span>DRONE-01</span> <span className="text-red-400/80">[ STANDBY ]</span></p>
          <p className="flex items-center gap-4 m-0"><span>DRONE-02</span> <span className="text-red-400/80">[ STANDBY ]</span></p>
          <p className="flex items-center gap-4 m-0"><span>DRONE-03</span> <span className="text-red-400/80">[ STANDBY ]</span></p>
        </div>
      </div>

      <div className="absolute bottom-4 right-4 z-[1000] bg-black/40 backdrop-blur-md border border-cyan-500/50 p-3 shadow-[0_0_15px_rgba(34,211,238,0.1)]">
        <p className="text-[9px] tracking-widest font-bold mb-3 text-cyan-500 border-b border-cyan-500/50 pb-1">AQI INDEX (µg/m³)</p>
        <div className="space-y-2">
          <div className="flex items-center gap-3"><div className="w-2 h-2 bg-green-500 shadow-[0_0_5px_#22c55e]"></div><span className="text-[9px] tracking-wider text-cyan-100">000-050 (Nominal)</span></div>
          <div className="flex items-center gap-3"><div className="w-2 h-2 bg-yellow-500 shadow-[0_0_5px_#eab308]"></div><span className="text-[9px] tracking-wider text-cyan-100">051-100 (Elevated)</span></div>
          <div className="flex items-center gap-3"><div className="w-2 h-2 bg-red-500 shadow-[0_0_5px_#ef4444]"></div><span className="text-[9px] tracking-wider text-cyan-100">100+ (Hazard)</span></div>
        </div>
      </div>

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