import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { SourceDocument } from "./source-document.js";

const FRONT_MATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/;
const SECTION_HEADING = /^## (.+?)\s*\{#([a-z0-9-]+)\}\s*$/;
const MANUAL_FILE = /^[a-z0-9-]+\.md$/;

/** Reads every data/manual/<file_id>.md and returns one document per `##` section. */
export async function loadManualDocuments(manualDir: string): Promise<SourceDocument[]> {
  const files = (await readdir(manualDir)).filter((name) => MANUAL_FILE.test(name)).sort();
  const documents: SourceDocument[] = [];
  for (const file of files) {
    const markdown = await readFile(path.join(manualDir, file), "utf8");
    documents.push(...parseManualFile(path.basename(file, ".md"), markdown));
  }
  return documents;
}

/** Splits one manual file into `manual:<file_id>#<anchor>` documents. Throws on malformed input. */
export function parseManualFile(fileId: string, markdown: string): SourceDocument[] {
  const frontMatter = FRONT_MATTER.exec(markdown);
  if (!frontMatter?.[1]) throw new Error(`manual/${fileId}.md: missing front matter`);
  const fields = parseFrontMatter(frontMatter[1]);
  if (fields.get("id") !== fileId) throw new Error(`manual/${fileId}.md: front matter id must be "${fileId}"`);
  const fileTitle = fields.get("title");
  if (!fileTitle) throw new Error(`manual/${fileId}.md: front matter title is missing`);

  const sections: { anchor: string; heading: string; lines: string[] }[] = [];
  for (const line of markdown.slice(frontMatter[0].length).split(/\r?\n/)) {
    if (line.startsWith("## ")) {
      const heading = SECTION_HEADING.exec(line);
      if (!heading?.[1] || !heading[2]) throw new Error(`manual/${fileId}.md: heading without {#anchor}: ${line}`);
      sections.push({ heading: heading[1], anchor: heading[2], lines: [] });
    } else {
      sections.at(-1)?.lines.push(line);
    }
  }

  const seenAnchors = new Set<string>();
  return sections.map((section) => {
    if (seenAnchors.has(section.anchor)) throw new Error(`manual/${fileId}.md: duplicate anchor ${section.anchor}`);
    seenAnchors.add(section.anchor);
    return {
      sourceRef: `manual:${fileId}#${section.anchor}`,
      sourceType: "manual",
      orderId: null,
      title: `นโยบายร้าน › ${fileTitle} › ${section.heading}`,
      content: section.lines.join("\n").trim(),
    };
  });
}

function parseFrontMatter(block: string): Map<string, string> {
  const fields = new Map<string, string>();
  for (const line of block.split(/\r?\n/)) {
    const separator = line.indexOf(":");
    if (separator === -1) continue;
    fields.set(line.slice(0, separator).trim(), line.slice(separator + 1).trim());
  }
  return fields;
}
