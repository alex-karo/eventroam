import type { Map } from "mapbox-gl/esm";

const prefix = "festival-label:";
const maxLineWidth = 192;
const horizontalPadding = 5;
const nameLineHeight = 16;
const categoryLineHeight = 14;
const graphemes =
  typeof Intl.Segmenter === "function" ? new Intl.Segmenter() : null;

export function festivalLabelImage(name: string, genre: string) {
  return prefix + JSON.stringify([name, genre]);
}

function splitGraphemes(text: string) {
  return graphemes
    ? Array.from(graphemes.segment(text), ({ segment }) => segment)
    : [...text];
}

function wrapText(context: CanvasRenderingContext2D, text: string) {
  const lines: string[] = [];
  let line = "";
  const fits = (value: string) =>
    context.measureText(value).width <= maxLineWidth;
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
  return lines;
}

function drawFestivalLabel(
  context: CanvasRenderingContext2D,
  name: string,
  genre: string,
  pixelRatio: number,
) {
  const rows = [
    {
      text: name,
      font: "700 12px Arial, sans-serif",
      height: nameLineHeight,
      color: "#151522",
    },
    {
      text: genre,
      font: "400 11px Arial, sans-serif",
      height: categoryLineHeight,
      color: "#393b4e",
    },
  ].flatMap(({ text, font, height, color }) => {
    context.font = font;
    return wrapText(context, text).map((text) => ({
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
  canvas.width = width * pixelRatio;
  canvas.height = height * pixelRatio;
  context.scale(pixelRatio, pixelRatio);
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
  context.fillStyle = "rgb(255 255 255 / 84%)";
  context.fill();
  context.textBaseline = "middle";
  context.textAlign = "left";
  let top = 0;
  for (const row of rows) {
    context.font = row.font;
    context.fillStyle = row.color;
    context.fillText(row.text, horizontalPadding, top + row.height / 2);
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
