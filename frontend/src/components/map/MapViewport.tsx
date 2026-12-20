"use client";

import { useEffect, useRef, useState } from "react";
import Script from "next/script";
import { fetchRouteApi, RouteGeometry } from "@/lib/api";

export interface MapPin {
  id: string;
  title: string;
  subtitle: string;
  lat: number;
  lng: number;
  eloc?: string;
  kind: "shelter" | "coldspot" | "bundle";
}

export interface LiveRoute {
  origin: [number, number];
  dest: [number, number];
  originLabel: string;
  destLabel: string;
  animate?: boolean;
}

interface MapViewportProps {
  center: [number, number];
  userLocation?: [number, number] | null;
  pins: MapPin[];
  selectedId?: string | null;
  activeRoute?: LiveRoute | null;
  onSelectPin?: (id: string) => void;
  heightClass?: string;
}

declare global {
  interface Window {
    mappls?: {
      Map: new (
        id: string,
        opts: { center: [number, number]; zoom: number }
      ) => {
        on: (evt: string, cb: () => void) => void;
      };
      elocMarker?: (opts: Record<string, unknown>) => unknown;
    };
  }
}

export default function MapViewport({
  center,
  userLocation,
  pins,
  selectedId,
  activeRoute,
  onSelectPin,
  heightClass = "h-72 sm:h-80",
}: MapViewportProps) {
  const mapplsKey = process.env.NEXT_PUBLIC_MAPPLS_API_KEY;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<import("leaflet").Map | null>(null);
  const layerGroupRef = useRef<import("leaflet").LayerGroup | null>(null);
  const leafletRef = useRef<typeof import("leaflet") | null>(null);
  const [provider, setProvider] = useState<"mappls" | "osm">(mapplsKey ? "mappls" : "osm");
  const [mapplsLoaded, setMapplsLoaded] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [routeMeta, setRouteMeta] = useState<RouteGeometry | null>(null);

  useEffect(() => {
    if (provider !== "mappls" || !mapplsLoaded || !window.mappls) return;
    try {
      const map = new window.mappls.Map("kosa-mappls-canvas", { center, zoom: 13 });
      map.on("load", () => {
        const elocs = pins.map((p) => p.eloc).filter(Boolean) as string[];
        if (window.mappls?.elocMarker && elocs.length > 0) {
          window.mappls.elocMarker({ map, elocs, fitbounds: false });
        }
      });
    } catch {
      setProvider("osm");
    }
  }, [provider, mapplsLoaded, center, pins]);

  // Mount Leaflet map once so re-renders never tear down tiles or race animations
  useEffect(() => {
    if (provider !== "osm" || !containerRef.current) return;
    let cancelled = false;
    let mapInstance: import("leaflet").Map | null = null;

    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !containerRef.current) return;
      leafletRef.current = L;
      mapInstance = L.map(containerRef.current, {
        center,
        zoom: 13,
        zoomControl: true,
        zoomAnimation: false,
      });
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap",
      }).addTo(mapInstance);
      layerGroupRef.current = L.layerGroup().addTo(mapInstance);
      mapRef.current = mapInstance;
      setMapReady(true);
    })();

    return () => {
      cancelled = true;
      setMapReady(false);
      layerGroupRef.current = null;
      mapRef.current = null;
      mapInstance?.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [provider]);

  // Update markers and real OSRM road route smoothly on the mounted Leaflet instance
  useEffect(() => {
    const mapInstance = mapRef.current;
    const layerGroup = layerGroupRef.current;
    const L = leafletRef.current;
    if (provider !== "osm" || !mapReady || !mapInstance || !layerGroup || !L) return;

    let cancelled = false;
    let rafId = 0;

    layerGroup.clearLayers();
    if (!activeRoute) {
      mapInstance.setView(center, mapInstance.getZoom(), { animate: false });
    }

    if (userLocation) {
      L.circleMarker(userLocation, {
        radius: 10,
        color: "#ffffff",
        weight: 3,
        fillColor: "#2563eb",
        fillOpacity: 0.95,
      })
        .addTo(layerGroup)
        .bindPopup("<strong>Your Location</strong>");
    }

    for (const pin of pins) {
      const color =
        pin.kind === "coldspot"
          ? "#ff4c70"
          : pin.kind === "bundle"
            ? "#fb6501"
            : "#10b981";
      const marker = L.circleMarker([pin.lat, pin.lng], {
        radius: selectedId === pin.id ? 12 : 9,
        color: "#ffffff",
        weight: 2.5,
        fillColor: color,
        fillOpacity: 0.95,
      }).addTo(layerGroup);

      marker.bindPopup(`<strong>${pin.title}</strong><br/>${pin.subtitle}`);
      marker.on("click", () => onSelectPin?.(pin.id));
    }

    (async () => {
      if (!activeRoute) {
        setRouteMeta(null);
        return;
      }
      const { origin, dest, originLabel, destLabel, animate } = activeRoute;
      const routeData = await fetchRouteApi(origin[0], origin[1], dest[0], dest[1]);
      if (cancelled || mapRef.current !== mapInstance) return;
      setRouteMeta(routeData);

      const coords =
        routeData.coordinates.length >= 2 ? routeData.coordinates : [origin, dest];

      const baseLine = L.polyline(coords, {
        color: "#2a1150",
        weight: 5,
        opacity: 0.9,
      }).addTo(layerGroup);

      L.polyline(coords, {
        color: "#fb6501",
        weight: 3,
        opacity: 0.95,
        dashArray: "8 8",
      }).addTo(layerGroup);

      L.circleMarker(origin, {
        radius: 8,
        color: "#ffffff",
        weight: 2.5,
        fillColor: "#ff4c70",
        fillOpacity: 1,
      })
        .addTo(layerGroup)
        .bindPopup(`<strong>Pickup / Origin:</strong> ${originLabel}`);

      L.circleMarker(dest, {
        radius: 9,
        color: "#ffffff",
        weight: 2.5,
        fillColor: "#10b981",
        fillOpacity: 1,
      })
        .addTo(layerGroup)
        .bindPopup(`<strong>Destination:</strong> ${destLabel}`);

      mapInstance.fitBounds(baseLine.getBounds(), { padding: [36, 36], animate: false });

      const rider = L.circleMarker(coords[0], {
        radius: 9,
        color: "#ffffff",
        weight: 3,
        fillColor: "#fb6501",
        fillOpacity: 1,
      })
        .addTo(layerGroup)
        .bindPopup(
          `<strong>Volunteer Route:</strong> ${routeData.distance_km} km (~${routeData.duration_min} min)`
        );

      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (animate && !reduceMotion && coords.length >= 2) {
        let startTs: number | null = null;
        const totalSegments = coords.length - 1;
        const durationMs = 5200;
        const tick = (ts: number) => {
          if (cancelled || mapRef.current !== mapInstance) return;
          if (startTs === null) startTs = ts;
          const progress = ((ts - startTs) % durationMs) / durationMs;
          const exact = progress * totalSegments;
          const idx = Math.min(totalSegments - 1, Math.floor(exact));
          const frac = exact - idx;
          const p0 = coords[idx];
          const p1 = coords[idx + 1];
          rider.setLatLng([
            p0[0] + (p1[0] - p0[0]) * frac,
            p0[1] + (p1[1] - p0[1]) * frac,
          ]);
          rafId = requestAnimationFrame(tick);
        };
        rafId = requestAnimationFrame(tick);
      }
    })();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
    };
  }, [provider, mapReady, center, userLocation, pins, selectedId, activeRoute, onSelectPin]);

  return (
    <div className={`relative w-full ${heightClass} rounded-3xl overflow-hidden border-2 border-white shadow-md bg-[#eef2f9]`}>
      <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
      {mapplsKey && provider === "mappls" && (
        <>
          <Script
            src={`https://sdk.mappls.com/map/sdk/web?v=3.0&access_token=${mapplsKey}`}
            strategy="afterInteractive"
          />
          <Script
            src={`https://sdk.mappls.com/map/sdk/plugins?access_token=${mapplsKey}`}
            strategy="afterInteractive"
            onLoad={() => setMapplsLoaded(true)}
            onError={() => setProvider("osm")}
          />
          <div id="kosa-mappls-canvas" className="w-full h-full" />
        </>
      )}

      {provider === "osm" && <div ref={containerRef} className="w-full h-full" />}

      {activeRoute && routeMeta && (
        <div className="pointer-events-none absolute bottom-3 left-3 right-3 z-[400] flex justify-start">
          <div className="bg-white/95 backdrop-blur-md border border-plum/15 rounded-2xl px-3.5 py-2 shadow-md text-[11px] font-bold text-plum flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-emerald-700 font-extrabold">
              ● {routeMeta.distance_km} km · ~{routeMeta.duration_min} min
            </span>
            <span className="text-plum-muted truncate max-w-[260px] sm:max-w-[360px]">
              via {routeMeta.road_summary}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
