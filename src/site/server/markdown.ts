export function markdownText(value: string) {
  return value
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[\\`*_[\]<>#~&]/g, "\\$&");
}

export function markdownLink(label: string, url: string) {
  return `[${markdownText(label)}](<${url}>)`;
}

export function markdownResponse(body: string) {
  return new Response(body, {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Cache-Control": "private, no-store",
      Vary: "Accept",
    },
  });
}
