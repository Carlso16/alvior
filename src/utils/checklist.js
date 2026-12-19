const CHECK_LINE_RE = /^\s*[-*]\s*\[([ xX])\](?:\s+(.*))?$/;

export function splitDescription(raw) {
  const text = String(raw ?? "");
  if (!text) return { notes: "", items: [] };

  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const noteLines = [];
  const items = [];

  for (const line of lines) {
    const m = line.match(CHECK_LINE_RE);
    if (m) {
      items.push({
        checked: m[1].toLowerCase() === "x",
        text: (m[2] ?? "").trim(),
      });
    } else {
      noteLines.push(line);
    }
  }

  while (noteLines.length > 0 && noteLines[noteLines.length - 1].trim() === "") {
    noteLines.pop();
  }

  return {
    notes: noteLines.join("\n"),
    items,
  };
}

export function serializeDescription(notes, items) {
  const cleanNotes = String(notes ?? "").replace(/\r\n/g, "\n").replace(/\n+$/, "");
  const checkLines = (items || [])
    .map((it) => ({
      checked: Boolean(it.checked),
      text: String(it.text ?? "").replace(/\r?\n+/g, " ").trim(),
    }))
    .filter((it) => it.text.length > 0)
    .map((it) => `- [${it.checked ? "x" : " "}] ${it.text}`);

  if (cleanNotes && checkLines.length > 0) {
    return `${cleanNotes}\n\n${checkLines.join("\n")}`;
  }
  if (checkLines.length > 0) {
    return checkLines.join("\n");
  }
  return cleanNotes;
}

export function countChecklist(raw) {
  const text = String(raw ?? "");
  if (!text || !text.includes("[")) return { total: 0, done: 0 };
  let total = 0;
  let done = 0;
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(CHECK_LINE_RE);
    if (m) {
      total++;
      if (m[1].toLowerCase() === "x") done++;
    }
  }
  return { total, done };
}
