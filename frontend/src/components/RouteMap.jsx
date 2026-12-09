import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { api } from '../lib/api.js';
import { Spinner } from './ui.jsx';

let googleMapsPromise;

export function loadGoogleMaps(key) {
  if (window.google?.maps?.importLibrary) return Promise.resolve(window.google.maps);
  if (googleMapsPromise) return googleMapsPromise;
  googleMapsPromise = new Promise((resolve, reject) => {
    const callbackName = `__driveMateMapsLoaded${Date.now()}`;
    window[callbackName] = () => {
      delete window[callbackName];
      resolve(window.google.maps);
    };
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&loading=async&callback=${callbackName}`;
    script.async = true;
    script.onerror = () => {
      delete window[callbackName];
      googleMapsPromise = null;
      reject(new Error('Google Maps JavaScript API লোড হয়নি। API key ও billing সেটিংস দেখুন।'));
    };
    document.head.appendChild(script);
  });
  return googleMapsPromise;
}

function GoogleRouteMap({ from, to, fromCoords, toCoords, apiKey }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const polylinesRef = useRef([]);
  const markersRef = useRef([]);
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [mapReady, setMapReady] = useState(false);

  useEffect(() => {
    let alive = true;
    loadGoogleMaps(apiKey)
      .then(async (maps) => {
        const { Map } = await maps.importLibrary('maps');
        if (!alive || !containerRef.current) return;
        mapRef.current = new Map(containerRef.current, {
          center: { lat: 23.8103, lng: 90.4125 },
          zoom: 10,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: true,
          mapId: 'DEMO_MAP_ID',
        });
        setMapReady(true);
      })
      .catch((err) => alive && setError(err.message));
    return () => {
      alive = false;
      polylinesRef.current.forEach((line) => line.setMap(null));
      polylinesRef.current = [];
      markersRef.current.forEach((marker) => { marker.map = null; });
      markersRef.current = [];
      mapRef.current = null;
      setMapReady(false);
    };
  }, [apiKey]);

  useEffect(() => {
    let alive = true;
    const map = mapRef.current;
    if (!map) return undefined;
    if (!from || !to) {
      setInfo(null);
      setError('');
      polylinesRef.current.forEach((line) => line.setMap(null));
      polylinesRef.current = [];
      markersRef.current.forEach((marker) => { marker.map = null; });
      markersRef.current = [];
      const selectedPoint = fromCoords || toCoords;
      if (!selectedPoint) return undefined;
      map.setCenter(selectedPoint);
      map.setZoom(14);
      loadGoogleMaps(apiKey).then(async (maps) => {
        const { AdvancedMarkerElement } = await maps.importLibrary('marker');
        if (alive) markersRef.current = [new AdvancedMarkerElement({ map, position: selectedPoint })];
      }).catch((err) => alive && setError(err.message));
      return () => { alive = false; };
    }
    setLoading(true);
    setError('');
    setInfo(null);
    polylinesRef.current.forEach((line) => line.setMap(null));
    polylinesRef.current = [];
    markersRef.current.forEach((marker) => { marker.map = null; });
    markersRef.current = [];

    (async () => {
      const maps = await loadGoogleMaps(apiKey);
      const { Route } = await maps.importLibrary('routes');
      const [route] = await Route.computeRoutes({
        origin: fromCoords || `${from}, Bangladesh`,
        destination: toCoords || `${to}, Bangladesh`,
        travelMode: 'DRIVING',
        fields: ['path', 'viewport', 'distanceMeters', 'durationMillis'],
      });
      if (!route) throw new Error('Google Maps-এ এই দুই স্থানের রাস্তার রুট পাওয়া যায়নি।');
      const lines = route.createPolylines();
      if (alive) {
        lines.forEach((line) => line.setMap(map));
        polylinesRef.current = lines;
        if (route.viewport) map.fitBounds(route.viewport, 32);
        setInfo({
          distanceKm: (route.distanceMeters / 1000).toFixed(1),
          durationMin: Math.round(route.durationMillis / 60000),
        });
      }
    })()
      .catch((err) => alive && setError(err.message || 'Google Maps route হিসাব করতে পারেনি।'))
      .finally(() => alive && setLoading(false));

    return () => { alive = false; };
  }, [from, to, fromCoords?.lat, fromCoords?.lng, toCoords?.lat, toCoords?.lng, apiKey, mapReady]);

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className="relative h-64">
        <div ref={containerRef} className="h-full w-full" />
        {loading && <div className="absolute inset-0 z-10 grid place-items-center bg-white/60"><Spinner className="!border-brand-200 !border-t-brand-700" /></div>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
        {info ? <span className="text-slate-700">🛣️ <b>{info.distanceKm} কিমি</b> · ⏱ আনুমানিক {info.durationMin} মিনিট</span>
          : <span className={error ? 'text-amber-700' : 'text-slate-500'}>{error || (from && to ? 'Google Maps লোড হচ্ছে…' : 'রুট দেখতে পিকআপ ও গন্তব্য দিন')}</span>}
        <span className="text-xs text-slate-400">Google Maps Routes</span>
      </div>
    </div>
  );
}

function OpenStreetMapRoute({ from, to, fromCoords, toCoords }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layerRef = useRef(null);
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const map = L.map(containerRef.current).setView([23.8103, 90.4125], 11);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);
    mapRef.current = map;
    const timer = setTimeout(() => map.invalidateSize(), 0);
    return () => { clearTimeout(timer); map.remove(); mapRef.current = null; };
  }, []);

  useEffect(() => {
    if (!from || !to) { setInfo(null); setError(''); return undefined; }
    let alive = true;
    setLoading(true);
    setError('');
    api.routeEstimate(from, to, fromCoords, toCoords)
      .then((result) => alive && setInfo(result))
      .catch((err) => alive && (setInfo(null), setError(err.message)))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [from, to, fromCoords?.lat, fromCoords?.lng, toCoords?.lat, toCoords?.lng]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    layerRef.current?.remove();
    layerRef.current = null;
    if (!info) {
      const selectedPoint = fromCoords || toCoords;
      if (selectedPoint) {
        map.setView([selectedPoint.lat, selectedPoint.lng], 14);
        layerRef.current = L.circleMarker([selectedPoint.lat, selectedPoint.lng], {
          radius: 9, color: '#dc2626', fillColor: '#dc2626', fillOpacity: 1,
        }).addTo(map);
      }
      return;
    }
    const group = L.layerGroup();
    const line = L.polyline(info.path, { color: '#2563eb', weight: 5, opacity: 0.85 }).addTo(group);
    L.circleMarker([info.pickup.lat, info.pickup.lng], { radius: 8, color: '#dc2626', fillColor: '#dc2626', fillOpacity: 1 }).bindTooltip(`📍 ${info.pickup.name}`).addTo(group);
    L.circleMarker([info.destination.lat, info.destination.lng], { radius: 8, color: '#1e3a8a', fillColor: '#1e3a8a', fillOpacity: 1 }).bindTooltip(`🏁 ${info.destination.name}`).addTo(group);
    group.addTo(map);
    layerRef.current = group;
    map.fitBounds(line.getBounds(), { padding: [30, 30] });
  }, [info, fromCoords?.lat, fromCoords?.lng, toCoords?.lat, toCoords?.lng]);

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className="relative h-64">
        <div ref={containerRef} className="h-full w-full" />
        {loading && <div className="absolute inset-0 z-[500] grid place-items-center bg-white/60"><Spinner className="!border-brand-200 !border-t-brand-700" /></div>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
        <span className="text-slate-700">{info ? <>🛣️ <b>{info.distance_km} কিমি</b> · ⏱ আনুমানিক {info.duration_min} মিনিট</> : error || 'রুট দেখতে পিকআপ ও গন্তব্য দিন'}</span>
        <span className="text-xs text-slate-400">Google Maps key নেই — OpenStreetMap fallback</span>
      </div>
    </div>
  );
}

export default function RouteMap(props) {
  const googleKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
  return googleKey ? <GoogleRouteMap {...props} apiKey={googleKey} /> : <OpenStreetMapRoute {...props} />;
}
