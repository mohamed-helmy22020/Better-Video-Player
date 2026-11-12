(() => {
  const VPE = globalThis.__VPE__;
  const Player = VPE.Player;
  const { cueLookupHref } = VPE;

  Object.assign(Player.prototype, {
    /** Visible cue text with markup removed, matching what the player draws. */
    cuePlainText(cue) {
      return String((cue && cue.text) || "")
        .replace(/<[^>]*>/g, "")
        .trim();
    },

    /** True when the configured template can produce a cue URL at all. */
    cueLookupEnabled() {
      return !!cueLookupHref(this.cueLookupUrl, "cue");
    },

    /**
     * Open the cue lookup template for a cue object or plain text. Returns
     * false when no usable template is configured, so callers can fall back
     * to their normal double-click behaviour.
     */
    openCueLookup(cue) {
      const text = typeof cue === "string" ? cue : this.cuePlainText(cue);
      const href = cueLookupHref(this.cueLookupUrl, text);
      if (!href) return false;
      // A new tab should not leave the video playing behind it.
      if (this.v && !this.v.paused) this.v.pause();
      // An anchor click is the path the word links already use, and it keeps
      // the opener severed without relying on window.open feature strings.
      const a = document.createElement("a");
      a.href = href;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      document.body.append(a);
      a.click();
      a.remove();
      return true;
    },
  });
})();
