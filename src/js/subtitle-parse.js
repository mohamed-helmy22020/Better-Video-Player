(() => {
  const VPE = globalThis.__VPE__;
  function decodeSubtitleBytes(bytes) {
    if (bytes.length >= 2) {
      if (bytes[0] === 0xff && bytes[1] === 0xfe)
        return new TextDecoder("utf-16le").decode(bytes);
      if (bytes[0] === 0xfe && bytes[1] === 0xff)
        return new TextDecoder("utf-16be").decode(bytes);
    }
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      return new TextDecoder("windows-1252").decode(bytes);
    }
  }

  /** SRT timing uses a comma before the milliseconds; WebVTT uses a dot. */
  function srtToVtt(text) {
    const lines = text
      .replace(/^\uFEFF/, "")
      .replace(/\r\n?/g, "\n")
      .split("\n");
    const out = ["WEBVTT", ""];
    let i = 0;
    while (i < lines.length) {
      // Cue numbers are optional in VTT and a naked number is not a cue
      // identifier anyone benefits from, so drop them along with blank lines.
      while (
        i < lines.length &&
        (!lines[i].trim() || /^\d+$/.test(lines[i].trim()))
      )
        i++;
      if (i >= lines.length) break;

      const timing = lines[i].trim();
      const m = timing.match(/^(\S+)\s*-->\s*(\S+)/);
      if (!m) {
        i++;
        continue;
      }
      // Anything after the end timestamp is SRT positioning data. WebVTT
      // spellings differ, and the browser's own layout is good enough, so drop
      // it rather than feeding invalid cue settings to the parser.
      out.push(m[1].replace(",", ".") + " --> " + m[2].replace(",", "."));
      i++;

      while (i < lines.length && lines[i].trim()) {
        out.push(lines[i]);
        i++;
      }
      out.push("");
    }
    return out.join("\n");
  }

  /** Split an ASS dialogue line into at most `count` fields; text keeps commas. */
  function splitAssFields(s, count) {
    const parts = [];
    let cur = "";
    for (const ch of s) {
      if (ch === "," && parts.length < count - 1) {
        parts.push(cur);
        cur = "";
      } else {
        cur += ch;
      }
    }
    parts.push(cur);
    return parts;
  }

  /**
   * Basic ASS/SSA conversion. Full ASS is a layout engine in itself; this keeps
   * the dialogue text and timing and throws away the positioning and styling.
   * That is still far more useful than refusing a file that is common for
   * subtitled video, and the plain result is readable with this player's own
   * caption styling.
   */
  function assToVtt(text) {
    const lines = text
      .replace(/^\uFEFF/, "")
      .replace(/\r\n?/g, "\n")
      .split("\n");
    const out = ["WEBVTT", ""];
    let inEvents = false;
    let format = null;

    const vttTime = (raw) => {
      const m = String(raw || "")
        .trim()
        .match(/^(\d+):(\d{1,2}):(\d{1,2})[.:](\d{1,3})$/);
      if (!m) return null;
      const frac = (m[4] + "00").slice(0, 3);
      return (
        m[1].padStart(2, "0") +
        ":" +
        m[2].padStart(2, "0") +
        ":" +
        m[3].padStart(2, "0") +
        "." +
        frac
      );
    };

    for (const raw of lines) {
      const line = raw.trim();
      if (/^\[events\]$/i.test(line)) {
        inEvents = true;
        continue;
      }
      if (/^\[/.test(line)) {
        inEvents = false;
        continue;
      }
      if (!inEvents) continue;

      const fm = line.match(/^Format:\s*(.*)$/i);
      if (fm) {
        format = fm[1].split(",").map((s) => s.trim().toLowerCase());
        continue;
      }
      const dm = line.match(/^Dialogue:\s*(.*)$/i);
      if (!dm || !format) continue;

      const fields = splitAssFields(dm[1], format.length);
      const iStart = format.indexOf("start");
      const iEnd = format.indexOf("end");
      const iText = format.indexOf("text");
      if (iStart < 0 || iEnd < 0 || iText < 0) continue;

      const start = vttTime(fields[iStart]);
      const end = vttTime(fields[iEnd]);
      const rawText = fields[iText] || "";
      if (!start || !end) continue;
      // Vector drawing blocks are coordinates, not dialogue.
      if (/\{\\p[1-9]/.test(rawText)) continue;

      let body = rawText
        .replace(/\{[^}]*\}/g, "") // {\i1}, {\pos(...)}, ...
        .replace(/\\[Nn]/g, "\n")
        .replace(/\\h/g, " ")
        .replace(/\\[^Nnh]/g, "");
      if (!body.trim()) continue;
      // Cue text is markup; escape the three characters that would otherwise
      // start a tag or an entity, then let the VTT parser decode them back.
      body = body
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
      out.push(start + " --> " + end);
      out.push(...body.split("\n"));
      out.push("");
    }
    return out.join("\n");
  }

  function normalizeVtt(text) {
    const src = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
    return /^WEBVTT(?:[ \t]|$)/.test(src) ? src : "WEBVTT\n\n" + src;
  }

  function subtitleToVtt(text, name) {
    const ext = String(name || "")
      .split(".")
      .pop()
      .toLowerCase();
    if (ext === "ass" || ext === "ssa") return assToVtt(text);
    if (ext === "srt" || ext === "sub") return srtToVtt(text);
    if (ext === "vtt") return normalizeVtt(text);
    // Unknown extension: a comma after the seconds is the SRT fingerprint,
    // otherwise assume the file is already WebVTT.
    return /-->[^\n]*,\d/.test(text) ? srtToVtt(text) : normalizeVtt(text);
  }

  // WebVTT cue markup is rendered by us, not by the browser's own caption
  // layer, so it is rebuilt from a small allow-list. Media metadata is
  // untrusted; the cue text may contain anything, and none of it may become

  Object.assign(VPE, { decodeSubtitleBytes, srtToVtt, splitAssFields, assToVtt, normalizeVtt, subtitleToVtt });
})();
