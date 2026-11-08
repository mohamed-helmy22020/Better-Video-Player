(() => {
  const VPE = globalThis.__VPE__;
  const Player = VPE.Player;
  const { el } = VPE;
  const SUB_EXT = /\.(vtt|srt|sub|ass|ssa)$/i;

  function isSubtitleFile(file) {
    return !!file && SUB_EXT.test(String(file.name || ""));
  }

  Object.assign(Player.prototype, {
    bindDragDrop() {
      const ui = this.ui;
      if (!ui || !ui.stage) return;
      if (ui.drop) return;

      const drop = el("div", "vpe-drop", "Drop subtitle file to load");
      drop.hidden = true;
      ui.drop = drop;
      if (ui.ui) ui.ui.append(drop);
      else ui.stage.appendChild(drop);

      const hasFiles = (dt) => {
        if (!dt) return false;
        const types = dt.types;
        if (types && typeof types.contains === "function")
          return types.contains("Files");
        if (Array.isArray(types)) return types.indexOf("Files") !== -1;
        if (types && typeof types.includes === "function")
          return types.includes("Files");
        return (dt.files && dt.files.length > 0) || (dt.items && dt.items.length > 0);
      };

      const show = () => {
        if (drop.hidden) drop.hidden = false;
      };
      const hide = () => {
        drop.hidden = true;
      };

      ui.stage.addEventListener(
        "dragenter",
        (e) => {
          if (!hasFiles(e.dataTransfer)) return;
          e.preventDefault();
          show();
          this.wake();
        },
        true,
      );

      ui.stage.addEventListener(
        "dragover",
        (e) => {
          if (!hasFiles(e.dataTransfer)) return;
          e.preventDefault();
          if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
          show();
          this.wake();
        },
        { capture: true, passive: false },
      );

      ui.stage.addEventListener(
        "dragleave",
        (e) => {
          if (!hasFiles(e.dataTransfer)) return;
          e.preventDefault();
          // Only hide when the pointer actually leaves the stage; moving
          // between the stage and its children must not flicker the overlay.
          if (!ui.stage.contains(e.relatedTarget)) hide();
        },
        true,
      );

      ui.stage.addEventListener("dragend", () => hide(), true);

      ui.stage.addEventListener(
        "drop",
        (e) => {
          if (!hasFiles(e.dataTransfer)) return;
          e.preventDefault();
          hide();
          const files = Array.from(
            (e.dataTransfer && e.dataTransfer.files) || [],
          );
          const subs = files.filter(isSubtitleFile);
          if (!subs.length) {
            this.showNote("Unsupported subtitle file");
            return;
          }
          // Load sequentially so each file gets its own cue set and note.
          (async () => {
            for (const f of subs) await this.addSubtitleFile(f);
          })();
        },
        true,
      );
    },
  });
})();
