(() => {
  const VPE = globalThis.__VPE__;

  function svg(inner) {
    return `<svg viewBox="0 0 24 24" width="100%" height="100%" fill="currentColor" aria-hidden="true">${inner}</svg>`;
  }

  function el(tag, className, html) {
    const n = document.createElement(tag);
    if (className) n.className = className;
    if (html != null) n.innerHTML = html;
    return n;
  }

  Object.assign(VPE, { svg, el });
})();
