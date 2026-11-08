(() => {
  const VPE = globalThis.__VPE__;

  const langNames = new Map();
  function languageName(code) {
    const tag = String(code || "").trim();
    if (!tag || /^(und|zxx|mul)$/i.test(tag)) return "";
    if (langNames.has(tag)) return langNames.get(tag);
    let name = tag.toUpperCase();
    try {
      const display = new Intl.DisplayNames([navigator.language || "en"], {
        type: "language",
      });
      const guess = display.of(tag);
      if (guess && guess !== tag && guess !== "root") name = guess;
    } catch {
      /* older engine: fall back to the raw tag */
    }
    langNames.set(tag, name);
    return name;
  }

  function fmt(seconds) {
    const s = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    return (
      (h ? h + ":" : "") +
      String(m).padStart(h ? 2 : 1, "0") +
      ":" +
      String(sec).padStart(2, "0")
    );
  }

  Object.assign(VPE, { fmt, languageName, langNames });
})();
