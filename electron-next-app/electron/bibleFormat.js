import vm from "vm";

function escapeNewlinesInStrings(src) {
  let out = "";
  let inStr = false;
  let escaped = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inStr) {
      if (escaped) {
        out += ch;
        escaped = false;
        continue;
      }
      if (ch === "\\") {
        out += ch;
        escaped = true;
        continue;
      }
      if (ch === '"') {
        out += ch;
        inStr = false;
        continue;
      }
      if (ch === "\n") {
        out += "\\n";
        continue;
      }
      if (ch === "\r") {
        out += "\\r";
        continue;
      }
      out += ch;
    } else {
      out += ch;
      if (ch === '"') inStr = true;
    }
  }
  return out;
}

function parseLegacy(raw) {
  return vm.runInNewContext("(" + escapeNewlinesInStrings(raw) + ")");
}

export function normalizeBible(source, name) {
  return {
    Name: name ?? source.Name ?? "",
    Testaments: (source.Testaments || []).map((testament) => ({
      Books: (testament.Books || []).map((book) => ({
        Chapters: (book.Chapters || []).map((chapter) => ({
          Verses: (chapter.Verses || []).map((verse, i) => ({
            ID: verse.ID || i + 1,
            Text: verse.Text || "",
          })),
        })),
      })),
    })),
  };
}

export function parseBible(raw) {
  const text = raw.replace(/^\uFEFF/, "");
  try {
    return JSON.parse(text);
  } catch {
    return parseLegacy(text);
  }
}
