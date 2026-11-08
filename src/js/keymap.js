(() => {
  const VPE = globalThis.__VPE__;
  const clamp = VPE.clamp;

  function detents(e) {
    const d = e.deltaY;
    const n = e.deltaMode === 1 ? d / 3 : e.deltaMode === 2 ? d : d / 100;
    return clamp(-n, -3, 3);
  }

  const PUNCT_BY_CODE = {
    Comma: [",", "<"],
    Period: [".", ">"],
    Slash: ["/", "?"],
    Semicolon: [";", ":"],
    Quote: ["'", '"'],
    BracketLeft: ["[", "{"],
    BracketRight: ["]", "}"],
    Minus: ["-", "_"],
    Equal: ["=", "+"],
    Backslash: ["\\", "|"],
  };

  function keyFromCode(e) {
    const c = e.code || "";
    if (/^Key[A-Z]$/.test(c)) return c.slice(3).toLowerCase();
    if (/^Digit[0-9]$/.test(c)) return c.slice(5);
    if (/^Numpad[0-9]$/.test(c)) {
      return e.getModifierState && e.getModifierState("NumLock")
        ? c.slice(6)
        : null;
    }
    if (c === "Space") return " ";
    const p = PUNCT_BY_CODE[c];
    return p ? p[e.shiftKey ? 1 : 0] : null;
  }

  function stepped(current, carry, amount, quantum, lo, hi) {
    const pool = carry + amount;
    const steps = Math.round(pool / quantum);
    return {
      value: clamp(
        Math.round((current + steps * quantum) * 1000) / 1000,
        lo,
        hi,
      ),
      carry: steps === 0 ? pool : pool - steps * quantum,
    };
  }

  Object.assign(VPE, { detents, PUNCT_BY_CODE, keyFromCode, stepped });
})();
