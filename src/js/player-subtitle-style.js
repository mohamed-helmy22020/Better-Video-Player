(() => {
  const VPE = globalThis.__VPE__;
  const Player = VPE.Player;
  const { } = VPE;

  const FONT_STACKS = {
    system: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    serif: 'Georgia, "Times New Roman", Times, serif',
    sans: 'Arial, Helvetica, sans-serif',
    mono: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  };

  function hexToRgb(hex) {
    const m = String(hex || "").trim().match(/^#?([0-9a-f]{6})$/i);
    if (!m) return "0, 0, 0";
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255].join(", ");
  }

  Object.assign(Player.prototype, {
    applySubtitleStyle() {
      const el = this.ui && this.ui.subs;
      if (!el) return;
      const s = (this.settings && this.settings.subtitleStyle) || {};
      const session = this.subSession || {};

      const set = (name, value) => {
        if (value == null || value === "") el.style.removeProperty(name);
        else el.style.setProperty(name, value);
      };

      const size = session.fontSize != null ? Number(session.fontSize) : Number(s.fontSize);
      set(
        "--vpe-sub-font-size",
        Number.isFinite(size) && size > 0 ? size + "px" : null,
      );

      const family = FONT_STACKS[String(s.fontFamily || "").toLowerCase()];
      set("--vpe-sub-font-family", family || null);

      set("--vpe-sub-color", s.color ? String(s.color) : null);

      const bg = s.backgroundColor ? String(s.backgroundColor) : "#000000";
      const opacityRaw = Number(s.backgroundOpacity);
      const opacity = Number.isFinite(opacityRaw)
        ? Math.min(Math.max(opacityRaw, 0), 1)
        : 0.62;
      set("--vpe-sub-bg", "rgba(" + hexToRgb(bg) + ", " + opacity + ")");

      const bottom =
        session.bottom != null ? Number(session.bottom) : Number(s.bottom);
      set(
        "--vpe-sub-bottom",
        Number.isFinite(bottom) && bottom >= 0 ? bottom + "px" : null,
      );

      set("--vpe-sub-font-weight", s.bold ? "700" : "600");
      set("--vpe-sub-font-style", s.italic ? "italic" : "normal");
      set(
        "--vpe-sub-text-shadow",
        s.outline === false ? "none" : "0 1px 3px rgba(0, 0, 0, 0.9)",
      );

      const mw = Number(s.maxWidth);
      set(
        "--vpe-sub-max-width",
        Number.isFinite(mw) && mw > 0 ? mw + "%" : null,
      );
    },
  });
})();
