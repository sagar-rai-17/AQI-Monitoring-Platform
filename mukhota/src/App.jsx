import React, { useRef, useState, useEffect } from 'react';
import { MapContainer, TileLayer, Marker, Tooltip, Circle } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
window.L = window.L || L;
import 'leaflet.heat';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip as ChartTooltip, ResponsiveContainer } from 'recharts';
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
      <div class="absolute w-full h-full border border-fuchsia-500/60 rounded-full border-dashed animate-[spin_4s_linear_infinite]"></div>
      <div class="absolute w-5 h-[1px] bg-fuchsia-400/80"></div>
      <div class="absolute h-5 w-[1px] bg-fuchsia-400/80"></div>
      <div class="relative w-2 h-2 bg-fuchsia-400 shadow-[0_0_12px_3px_rgba(217,70,239,0.9)] rotate-45"></div>
    </div>
  `,
  iconSize: [32, 32],
  iconAnchor: [16, 16]
});
function App() {
  const mapRef = useRef(null);
  const droneMarkersRef = useRef({});
  const heatLayerRef = useRef(null);
  const [isConnected, setIsConnected] = useState(false);
  const [currentTime, setCurrentTime] = useState(new Date());
  const [fleetStats, setFleetStats] = useState({});
  const [chartData, setChartData] = useState([]);
  const [hazardAlert, setHazardAlert] = useState({ active: false, triggerDrone: null });
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    const fetchHistory = async () => {
      try {
        const response = await fetch('http://localhost:8000/api/telemetry/history');
        if (response.ok) {
          const data = await response.json();
          setChartData(data.history || []);
        }
      } catch (error) {
        console.error("Failed to load historical telemetry:", error);
      }
    };
    fetchHistory();
  }, []);
  useEffect(() => {
    const ws = new WebSocket('ws://localhost:8000/ws/telemetry');

    ws.onopen = () => setIsConnected(true);
    ws.onclose = () => setIsConnected(false);

    ws.onmessage = (event) => {
      const payload = JSON.parse(event.data);
      
      if (payload.drones) {
        setFleetStats(payload.drones);
        let criticalDrone = null;
        for (const [id, data] of Object.entries(payload.drones)) {
          if (data.aqi > 140) {
            criticalDrone = id;
            break; 
          }
        }
        if (criticalDrone) {
          setHazardAlert({ active: true, triggerDrone: criticalDrone });
        } else {
          setHazardAlert({ active: false, triggerDrone: null });
        }
        const timeStr = payload.timestamp 
          ? new Date(payload.timestamp).toLocaleTimeString([], { hour12: false }) 
          : new Date().toLocaleTimeString([], { hour12: false });
        const newChartPoint = { time: timeStr };
        Object.entries(payload.drones).forEach(([id, data]) => {
          newChartPoint[id] = Math.round(data.aqi);
        });
        setChartData(prevData => {
          const updated = [...prevData, newChartPoint];
          return updated.length > 30 ? updated.slice(updated.length - 30) : updated;
        });
      }
      const map = mapRef.current;
      if (!map) return;
      if (payload.drones) {
        Object.entries(payload.drones).forEach(([droneId, data]) => {
          if (!droneMarkersRef.current[droneId]) {
            const marker = L.marker([data.lat, data.lng], { icon: droneBlipIcon }).addTo(map);
            marker.bindTooltip(droneId, {
              permanent: true,
              direction: "top",
              offset: [0, -10],
              className: "text-fuchsia-200 font-bold text-[11px] tracking-widest drop-shadow-[0_0_3px_rgba(217,70,239,0.8)]"
            });
            droneMarkersRef.current[droneId] = marker;
          } else {
            droneMarkersRef.current[droneId].setLatLng([data.lat, data.lng]);
          }
        });
      }
      if (payload.heatmap && payload.heatmap.length > 0) {
        if (!heatLayerRef.current) {
          heatLayerRef.current = L.heatLayer(payload.heatmap, {
            radius: 20, blur: 35, maxZoom: 15, max: 1.0, minOpacity: 0.0, 
            gradient: { 0.4: '#10b981', 0.6: '#eab308', 0.8: '#f97316', 1.0: '#ef4444' }
          }).addTo(map);
        } else {
          heatLayerRef.current.setLatLngs(payload.heatmap);
        }
      }
    };
    return () => {
      ws.close();
      Object.values(droneMarkersRef.current).forEach(marker => marker.remove());
      droneMarkersRef.current = {};
      if (heatLayerRef.current) {
        heatLayerRef.current.remove(); 
        heatLayerRef.current = null;
      }
    };
  }, []);
  const campusLocations = [
    { name: "JAMES THOMASON BLDG", coords: [29.8649, 77.8966] },
    { name: "LHC", coords: [29.8665, 77.8940] },
    { name: "RAVINDRA BHAWAN", coords: [29.8615, 77.9025] },
    { name: "KASTURBA BHAWAN", coords: [29.8655, 77.9015] },
    { name: "HYDROLOGY DEPT", coords: [29.8690, 77.8955] }
  ];
  const getAqiColor = (aqi) => {
    if (aqi <= 50) return "text-green-400";
    if (aqi <= 100) return "text-yellow-400";
    return "text-red-500 shadow-red-500/50";
  };
  const exportToCSV = () => {
    if (!chartData || chartData.length === 0) return;
    const headers = ['Time', 'DRONE-01', 'DRONE-02', 'DRONE-03'];
    const csvRows = chartData.map(row => {
      return [
        row.time || '',
        row['DRONE-01'] || 0,
        row['DRONE-02'] || 0,
        row['DRONE-03'] || 0
      ].join(',');
    });
    const csvString = [headers.join(','), ...csvRows].join('\n');
    const blob = new Blob([csvString], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'aqi_telemetry_report.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };
  return (
    <div className="h-screen w-screen bg-[#0a0a0a] text-cyan-400 font-mono relative overflow-hidden">
      {!isConnected && (
        <div className="absolute inset-0 z-[99999] bg-black/80 backdrop-blur-sm border-[8px] border-red-900/50 flex flex-col items-center justify-center">
          <div className="text-center animate-pulse">
            <h1 className="text-red-500 font-bold tracking-[0.3em] text-4xl md:text-5xl drop-shadow-[0_0_25px_rgba(220,38,38,0.8)] mb-4">
              [ SYSTEM OFFLINE ]
            </h1>
            <p className="text-red-400/80 tracking-widest text-lg md:text-xl font-bold">
              AWAITING TELEMETRY RECONNECTION...
            </p>
          </div>
        </div>
      )}
      {hazardAlert.active && (
        <div className="pointer-events-none absolute inset-0 z-[9999] border-[4px] border-red-600/80 shadow-[inset_0_0_120px_rgba(220,38,38,0.3)] animate-pulse" />
      )}
      {hazardAlert.active && (
        <div className="absolute top-6 left-1/2 -translate-x-1/2 z-[10000] bg-black/80 backdrop-blur-md border-y border-red-600 p-4 shadow-[0_0_30px_rgba(220,38,38,0.4)] flex flex-col items-center min-w-[500px]">
          <h2 className="text-red-500 font-bold tracking-[0.2em] text-sm flex items-center gap-3">
            <span className="w-2.5 h-2.5 bg-red-500 rounded-full animate-ping" />
            [ CRITICAL HAZARD DETECTED: EVACUATION ADVISORY ACTIVE ]
            <span className="w-2.5 h-2.5 bg-red-500 rounded-full animate-ping" />
          </h2>
          <p className="text-red-400/80 text-xs tracking-widest mt-2 font-bold animate-pulse">
            WARNING LOCATION: {hazardAlert.triggerDrone} AREA
          </p>
        </div>
      )}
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
        .recharts-tooltip-wrapper {
          outline: none !important;
        }
      `}</style>
      <div className={`absolute top-4 left-4 z-[1000] bg-black/40 backdrop-blur-md border p-4 shadow-[0_0_15px_rgba(34,211,238,0.1)] transition-colors duration-300 ${hazardAlert.active ? 'border-red-500/50' : 'border-cyan-500/50'}`}>
        <h1 className={`text-sm font-bold flex items-center gap-2 tracking-widest ${hazardAlert.active ? 'text-red-400' : 'text-cyan-300'}`}>
          <div className={`w-2 h-2 rounded-full ${isConnected ? (hazardAlert.active ? 'bg-red-500 animate-pulse' : 'bg-cyan-400 animate-pulse') : 'bg-gray-500'}`} />
          SYSTEM: {isConnected ? (hazardAlert.active ? 'HAZARD OVERRIDE' : 'TELEMETRY ACTIVE') : 'OFFLINE'}
        </h1>
        <p className="text-xs text-cyan-600/80 mt-2 tracking-wider">
          {currentTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })} HRS | {currentTime.toLocaleDateString()}
        </p>
        <p className="text-[10px] text-cyan-700 mt-1 tracking-widest flex items-center gap-2">
          <span>TARGET_ZONE: IIT_ROORKEE</span>
          <span className="text-cyan-800">|</span>
          <span className="text-cyan-500 font-bold">ACTIVE_UNITS: {Object.keys(fleetStats).length}/3</span>
        </p>
      </div>
      <div className="absolute top-4 right-4 z-[1000] bg-black/40 backdrop-blur-md border border-cyan-500/50 p-3 shadow-[0_0_15px_rgba(34,211,238,0.1)]">
        <p className="text-[9px] tracking-widest font-bold mb-3 text-cyan-500 border-b border-cyan-500/50 pb-1">AQI INDEX (µg/m³)</p>
        <div className="space-y-2">
          <div className="flex items-center gap-3"><div className="w-2 h-2 bg-green-500 shadow-[0_0_5px_#22c55e]"></div><span className="text-[9px] tracking-wider text-cyan-100">000-050 (NOMINAL)</span></div>
          <div className="flex items-center gap-3"><div className="w-2 h-2 bg-yellow-500 shadow-[0_0_5px_#eab308]"></div><span className="text-[9px] tracking-wider text-cyan-100">051-100 (ELEVATED)</span></div>
          <div className="flex items-center gap-3"><div className="w-2 h-2 bg-red-500 shadow-[0_0_5px_#ef4444]"></div><span className="text-[9px] tracking-wider text-cyan-100">100+ (HAZARD)</span></div>
        </div>
      </div>
      <div className="absolute bottom-4 left-4 z-[1000] bg-black/40 backdrop-blur-md border border-cyan-500/50 p-3 w-64 shadow-[0_0_15px_rgba(34,211,238,0.1)] flex flex-col">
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
      <div className={`absolute bottom-4 right-4 z-[1000] bg-black/60 backdrop-blur-md border p-3 w-[450px] shadow-[0_0_15px_rgba(34,211,238,0.1)] rounded-sm transition-colors duration-300 ${hazardAlert.active ? 'border-red-500/50' : 'border-cyan-500/50'}`}>
        <div className={`flex justify-between items-center border-b pb-1 mb-2 transition-colors duration-300 ${hazardAlert.active ? 'border-red-500/50' : 'border-cyan-500/50'}`}>
          <h2 className={`text-[9px] tracking-widest font-bold ${hazardAlert.active ? 'text-red-500' : 'text-cyan-500'}`}>
            REAL-TIME FLEET AQI TELEMETRY (LAST 30s)
          </h2>
          <button 
            onClick={exportToCSV}
            className="text-[8px] tracking-widest font-bold text-cyan-300 border border-cyan-500/50 px-2 py-1 bg-black/50 hover:bg-cyan-900/50 hover:text-cyan-100 transition-colors cursor-pointer rounded-sm"
          >
            EXPORT REPORT
          </button>
        </div>
        <div className="w-full pt-2">
          <ResponsiveContainer width="100%" height={150}>
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="2 2" stroke={hazardAlert.active ? "#7f1d1d" : "#164e63"} vertical={false} />
              <XAxis dataKey="time" stroke={hazardAlert.active ? "#ef4444" : "#0891b2"} fontSize={9} tickMargin={8} minTickGap={20} />
              <YAxis stroke={hazardAlert.active ? "#ef4444" : "#0891b2"} fontSize={9} domain={[0, 'dataMax + 20']} width={25} tickCount={5} />
              <ChartTooltip
                contentStyle={{ backgroundColor: 'rgba(0,0,0,0.8)', border: `1px solid ${hazardAlert.active ? '#ef4444' : '#06b6d4'}`, borderRadius: '4px' }}
                itemStyle={{ fontSize: '11px', fontWeight: 'bold' }}
                labelStyle={{ fontSize: '10px', color: '#67e8f9', marginBottom: '4px' }}
              />
              <Line type="stepAfter" dataKey="DRONE-01" stroke="#ef4444" strokeWidth={2} dot={false} isAnimationActive={false} />
              <Line type="stepAfter" dataKey="DRONE-02" stroke="#eab308" strokeWidth={2} dot={false} isAnimationActive={false} />
              <Line type="stepAfter" dataKey="DRONE-03" stroke="#22d3ee" strokeWidth={2} dot={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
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
            className="text-orange-400 font-bold text-[8px] tracking-widest drop-shadow-[0_0_3px_rgba(249,115,22,0.8)]"
          >
            CRITICAL MONITORING ZONE
          </Tooltip>
        </Circle>
      </MapContainer>
    </div>
  );
}

export default App;