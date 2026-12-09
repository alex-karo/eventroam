import type { Map } from "mapbox-gl/esm";

const prefix = "festival-label:";
const maxLineWidth = 192;
const horizontalPadding = 5;
const nameLineHeight = 16;
const categoryLineHeight = 14;
const flagNameLines = 2;
const flagCategoryLines = 4;
export const maxFlagHeight =
  nameLineHeight * flagNameLines + categoryLineHeight * flagCategoryLines;
const graphemes =
  typeof Intl.Segmenter === "function" ? new Intl.Segmenter() : null;

type FlagStyle = {
  color: string;
  maxWidth: number;
  alignRight: boolean;
};

export function festivalLabelImage(name: string, genre: string) {
  return prefix + JSON.stringify([name, genre]);
}

function splitGraphemes(text: string) {
  return graphemes
    ? Array.from(graphemes.segment(text), ({ segment }) => segment)
    : [...text];
}

function ellipsize(text: string, fits: (value: string) => boolean) {
  const segments = splitGraphemes(text);
  while (segments.length && !fits(segments.join("") + "…")) {
    segments.pop();
  }
  return segments.join("").trimEnd() + "…";
}

function wrapText(
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = Infinity,
) {
  const lines: string[] = [];
  let line = "";
  const fits = (value: string) => context.measureText(value).width <= maxWidth;
  for (const word of text.trim().split(/\s+/u)) {
    const next = line ? `${line} ${word}` : word;
    if (fits(next)) {
      line = next;
      continue;
    }
    if (line) {
      lines.push(line);
    }
    if (fits(word)) {
      line = word;
      continue;
    }
    line = "";
    for (const segment of splitGraphemes(word)) {
      if (line && !fits(line + segment)) {
        lines.push(line);
        line = "";
      }
      line += segment;
    }
  }
  if (line) {
    lines.push(line);
  }
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] = ellipsize(lines[maxLines - 1], fits);
  }
  return lines;
}

export function drawFestivalLabel(
  context: CanvasRenderingContext2D,
  name: string,
  genre: string,
  pixelRatio: number,
  flag?: FlagStyle,
) {
  const tip = flag ? 4 : 0;
  const lineWidth = flag
    ? Math.min(maxLineWidth, flag.maxWidth - 2 * horizontalPadding - tip)
    : maxLineWidth;
  const rows = [
    {
      text: name,
      font: "700 12px Arial, sans-serif",
      height: nameLineHeight,
      color: "#151522",
      maxLines: flag ? flagNameLines : undefined,
    },
    {
      text: genre,
      font: "400 11px Arial, sans-serif",
      height: categoryLineHeight,
      color: "#393b4e",
      maxLines: flag ? flagCategoryLines : undefined,
    },
  ].flatMap(({ text, font, height, color, maxLines }) => {
    context.font = font;
    return wrapText(context, text, lineWidth, maxLines).map((text) => ({
      text,
      font,
      height,
      color,
      width: Math.ceil(context.measureText(text).width) + 2 * horizontalPadding,
    }));
  });
  const first = rows[0];
  if (!first) {
    return null;
  }
  // Follow the right edge of each row. Fill the outline once to keep one opacity.
  const corners = [
    [0, 0],
    [first.width, 0],
  ];
  let height = 0;
  rows.forEach((row, index) => {
    height += row.height;
    const next = rows[index + 1];
    if (next?.width !== row.width) {
      corners.push([row.width, height]);
      if (next) {
        corners.push([next.width, height]);
      }
    }
  });
  corners.push([0, height]);
  const width = Math.max(...rows.map((row) => row.width));
  const { canvas } = context;
  canvas.width = (width + tip) * pixelRatio;
  canvas.height = height * pixelRatio;
  context.scale(pixelRatio, pixelRatio);
  context.save();
  if (flag?.alignRight) {
    context.translate(width, 0);
    context.scale(-1, 1);
  } else {
    context.translate(tip, 0);
  }
  context.beginPath();
  context.moveTo(0, height / 2);
  corners.forEach(([x, y], index) => {
    const [previousX, previousY] = corners.at(index - 1)!;
    const [nextX, nextY] = corners[(index + 1) % corners.length];
    const radius = Math.min(
      4,
      Math.hypot(previousX - x, previousY - y) / 2,
      Math.hypot(nextX - x, nextY - y) / 2,
    );
    context.arcTo(x, y, nextX, nextY, radius);
  });
  context.closePath();
  if (tip) {
    const middle = height / 2;
    context.moveTo(1, middle - 4.5);
    context.lineTo(1, middle + 4.5);
    context.lineTo(-tip, middle);
    context.closePath();
  }
  context.fillStyle = flag?.color || "rgb(255 255 255 / 84%)";
  context.fill();
  context.restore();
  context.textBaseline = "middle";
  context.textAlign = flag?.alignRight ? "right" : "left";
  const textX = flag?.alignRight
    ? width - horizontalPadding
    : tip + horizontalPadding;
  let top = 0;
  for (const row of rows) {
    context.font = row.font;
    context.fillStyle = flag ? "white" : row.color;
    context.fillText(row.text, textX, top + row.height / 2);
    top += row.height;
  }
  return true;
}

export function addFestivalLabelImages(map: Map) {
  const context = document.createElement("canvas").getContext("2d");
  if (!context) {
    return;
  }
  const pixelRatio = window.devicePixelRatio > 1 ? 2 : 1;
  map.on("styleimagemissing", ({ id }) => {
    if (!id.startsWith(prefix)) {
      return;
    }
    const [name, genre] = JSON.parse(id.slice(prefix.length)) as [
      string,
      string,
    ];
    if (drawFestivalLabel(context, name, genre, pixelRatio)) {
      const { width, height } = context.canvas;
      let image: ImageData;
      try {
        image = context.getImageData(0, 0, width, height);
      } catch {
        return;
      }
      map.addImage(id, image, { pixelRatio });
    }
  });
}
