"use client";
import { useEffect, useRef, useState } from "react";
import type * as mapboxgl from "mapbox-gl/esm";
import { applyMapboxPalette, mapboxRequest, mapboxStyle } from "@/site/mapbox";
import styles from "./location-map.module.css";

export function locationZoom(precision: string) {
  const zooms: Record<string, number> = {
    exact: 14,
    approximate: 11,
    locality: 9,
    region: 6,
    unknown: 5,
  };
  return zooms[precision] ?? zooms.unknown;
}
export function LocationMap({
  latitude,
  longitude,
  precision,
}: Readonly<{ latitude: number; longitude: number; precision: string }>) {
  const container = useRef<HTMLDivElement>(null);
  const [error, setError] = useState(false);
  const token = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;
  const style = mapboxStyle();
  useEffect(() => {
    if (!token || !container.current) {
      return;
    }
    let disposed = false;
    let map: mapboxgl.Map | undefined;
    let marker: mapboxgl.Marker | undefined;
    let observer: ResizeObserver | undefined;
    async function start() {
      try {
        const gl = await import("mapbox-gl/esm");
        if (disposed || !container.current) {
          return;
        }
        if (!gl.supported()) {
          throw new Error("Map unavailable");
        }
        const instance = new gl.Map({
          container: container.current,
          accessToken: token,
          style,
          center: [longitude, latitude],
          zoom: locationZoom(precision),
          scrollZoom: false,
          attributionControl: true,
          transformRequest: mapboxRequest,
        });
        map = instance;
        instance.once("style.load", () => {
          if (!disposed) {
            applyMapboxPalette(instance, style);
          }
        });
        instance.addControl(
          new gl.NavigationControl({ showCompass: false }),
          "top-right",
        );
        marker = new gl.Marker({ color: "#5144B5" })
          .setLngLat([longitude, latitude])
          .addTo(instance);
        instance.on("error", () => setError(true));
        observer = new ResizeObserver(() => map?.resize());
        observer.observe(container.current);
      } catch {
        if (!disposed) {
          setError(true);
        }
      }
    }
    void start();
    return () => {
      disposed = true;
      observer?.disconnect();
      marker?.remove();
      map?.remove();
    };
  }, [token, style, latitude, longitude, precision]);
  return (
    <div className={styles.map}>
      {token && (
        <div
          className={styles.canvas}
          ref={container}
          aria-label="Edition location map"
        />
      )}
      {(!token || error) && (
        <p className={styles.fallback} role="status">
          Map is unavailable. Use the external map link to view this location.
        </p>
      )}
    </div>
  );
}
