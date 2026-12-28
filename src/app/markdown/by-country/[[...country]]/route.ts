import { requestCountryPage } from "@/site/server/country-pages";
import {
  markdownLink,
  markdownResponse,
  markdownText,
} from "@/site/server/markdown";
import { byCountryPath } from "@/site/site";

function tableRow(cells: string[]) {
  return `| ${cells.map((cell) => cell.replaceAll("|", "\\|")).join(" | ")} |`;
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ country?: string[] }> },
) {
  const { country } = await params;
  const page = await requestCountryPage(country?.join("/"));
  const lines = [
    `# ${markdownText(page.heading)}`,
    "",
    markdownLink("Canonical page", page.origin + page.path),
    "",
  ];
  if (page.kind === "index") {
    for (const { region, countries } of page.groups) {
      lines.push(`## ${region}`, "");
      for (const { name, path } of countries) {
        lines.push(`- ${markdownLink(name, page.origin + path)}`);
      }
      lines.push("");
    }
    if (!page.groups.length) {
      lines.push("No published editions.", "");
    }
  } else {
    lines.push(
      markdownLink("Browse by country", page.origin + byCountryPath),
      "",
      tableRow(page.columns),
      tableRow(page.columns.map(() => "---")),
    );
    for (const row of page.rows) {
      const dates = row.dateLabel
        ? `${row.dates} (${row.dateLabel})`
        : row.dates;
      lines.push(
        tableRow([
          markdownLink(row.name, page.origin + row.path),
          ...[dates, row.city, row.topics, row.otherTerms].map(markdownText),
        ]),
      );
    }
    lines.push("");
  }
  return markdownResponse(lines.join("\n"));
}
