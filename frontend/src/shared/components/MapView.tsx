import { useEffect, useRef } from "react";
import L from "leaflet";
import { formatINR } from "../lib/currency";

export interface MapMarkerItem {
  id: number;
  title: string;
  lat: number;
  lng: number;
  priceInr: number;
  ecoCertified?: boolean;
}

interface MapViewProps {
  items: MapMarkerItem[];
  onSelect: (id: number) => void;
}

export function MapView({ items, onSelect }: MapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [20.5937, 78.9629],
      zoom: 5,
      zoomControl: true,
    });

    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    if (items.length === 0) return;

    const bounds: L.LatLngTuple[] = [];
    items.forEach((item) => {
      const bg = item.ecoCertified ? "#2f5d3a" : "#121212";
      const icon = L.divIcon({
        className: "staygrid-price-pill",
        html: `<button type="button" style="background:${bg};color:#fff;padding:4px 10px;border-radius:9999px;font-size:11px;font-weight:700;border:1px solid rgba(255,255,255,0.85);box-shadow:0 2px 6px rgba(0,0,0,0.18);white-space:nowrap;cursor:pointer;">${formatINR(item.priceInr)}</button>`,
        iconSize: [72, 26],
        iconAnchor: [36, 13],
      });

      const marker = L.marker([item.lat, item.lng], { icon, title: item.title });
      marker.on("click", () => onSelect(item.id));
      marker.addTo(group);
      bounds.push([item.lat, item.lng]);
    });

    if (bounds.length === 1) {
      map.setView(bounds[0], 12);
    } else if (bounds.length > 1) {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 12 });
    }
  }, [items, onSelect]);

  return (
    <div
      ref={containerRef}
      className="h-[520px] w-full overflow-hidden border border-[#e5e5e5] bg-[#f4f4f4]"
    />
  );
}
