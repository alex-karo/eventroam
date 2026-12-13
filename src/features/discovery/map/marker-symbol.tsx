import {
  markerArtwork,
  symbolTransform,
  type MapMarker,
} from "./map-marker-symbol";

export function MarkerSymbol({
  symbol,
  className,
  monochrome = false,
}: Readonly<{
  symbol: MapMarker;
  className?: string;
  monochrome?: boolean;
}>) {
  const { size, paths } = markerArtwork(symbol);
  const markerStyle =
    "pair" in symbol ? { padding: 0 } : { backgroundColor: symbol.color };
  return (
    <svg
      className={className}
      viewBox={`0 0 ${size} ${size}`}
      fill="none"
      stroke={monochrome ? "currentColor" : "white"}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={monochrome ? undefined : markerStyle}
      aria-hidden="true"
    >
      {paths.map((shape, index) => (
        <path
          key={index}
          d={shape.path}
          fill={shape.fill && monochrome ? "currentColor" : shape.fill}
          stroke={shape.fill ? "none" : undefined}
          strokeWidth={shape.strokeWidth}
          transform={symbolTransform(shape)}
        />
      ))}
    </svg>
  );
}
