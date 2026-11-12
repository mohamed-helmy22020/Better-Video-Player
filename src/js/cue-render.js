(() => {
  const VPE = globalThis.__VPE__;
  const CUE_TAGS = new Set(["B", "I", "U", "BR", "RUBY", "RT", "SPAN"]);

  // Word lookup is configured by the user in the popup. The template is only
  // ever used to build an http(s) URL with the encoded word substituted in:
  // anything else (javascript:, data:, a template without the placeholder) is
  // ignored, and cue text itself never reaches a URL or innerHTML.
  const WORD_PLACEHOLDER = "${word}";
  const CUE_PLACEHOLDER = "${cue}";
  let wordSegmenter; // undefined until probed; null when unavailable

  /**
   * Fill a user-configured lookup template. Words and whole cues share the
   * same scheme guard: a bare host gains https, and anything that is not
   * http(s) after substitution is refused.
   */
  function templateHref(template, placeholder, value) {
    const raw = String(template || "").trim();
    if (!raw || !raw.includes(placeholder)) return null;
    const filled = raw.split(placeholder).join(encodeURIComponent(value));
    // Accept both a full URL and the bare "www.example.com/${word}" form.
    const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(filled)
      ? filled
      : "https://" + filled;
    try {
      const url = new URL(withScheme);
      return url.protocol === "http:" || url.protocol === "https:"
        ? url.href
        : null;
    } catch {
      return null;
    }
  }

  function wordLookupHref(template, word) {
    return templateHref(template, WORD_PLACEHOLDER, word);
  }

  function cueLookupHref(template, cue) {
    const text = String(cue || "").replace(/\s+/g, " ").trim();
    if (!text) return null;
    return templateHref(template, CUE_PLACEHOLDER, text);
  }

  function cueWordSegmenter() {
    if (wordSegmenter !== undefined) return wordSegmenter;
    try {
      wordSegmenter =
        typeof Intl.Segmenter === "function"
          ? new Intl.Segmenter(undefined, { granularity: "word" })
          : null;
    } catch {
      wordSegmenter = null;
    }
    return wordSegmenter;
  }

  function appendCueWord(parent, word, template) {
    const href = wordLookupHref(template, word);
    if (!href) {
      parent.appendChild(document.createTextNode(word));
      return;
    }
    const link = document.createElement("a");
    link.className = "vpe-word";
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = word;
    parent.appendChild(link);
  }

  /**
   * Split text nodes into word links, leaving the markup around them alone so
   * bold/italic/ruby formatting survives. Intl.Segmenter knows where words end
   * in scripts that do not use spaces; the regex is for engines without it.
   */
  function appendCueText(parent, text, template) {
    if (!text) return;
    if (!template) {
      parent.appendChild(document.createTextNode(text));
      return;
    }

    const segmenter = cueWordSegmenter();
    if (segmenter) {
      for (const part of segmenter.segment(text)) {
        if (part.isWordLike) appendCueWord(parent, part.segment, template);
        else parent.appendChild(document.createTextNode(part.segment));
      }
      return;
    }

    const runs = text.match(
      /[\p{L}\p{N}\p{M}]+(?:['\u2018\u2019-][\p{L}\p{N}\p{M}]+)*|[^\p{L}\p{N}\p{M}]+/gu,
    ) || [text];
    for (const run of runs) {
      if (/[\p{L}\p{N}\p{M}]/u.test(run)) appendCueWord(parent, run, template);
      else parent.appendChild(document.createTextNode(run));
    }
  }

  function appendCueNode(node, parent, template) {
    if (node.nodeType === 3) {
      appendCueText(parent, node.data, template);
      return;
    }
    if (node.nodeType !== 1) return;
    const tag = node.tagName;
    if (tag === "BR") {
      parent.appendChild(document.createElement("br"));
      return;
    }
    if (!CUE_TAGS.has(tag)) {
      for (const child of node.childNodes)
        appendCueNode(child, parent, template);
      return;
    }
    const copy = document.createElement(tag.toLowerCase());
    for (const child of node.childNodes) appendCueNode(child, copy, template);
    parent.appendChild(copy);
  }

  function cueToFragment(cue, template) {
    const wrap = document.createElement("div");
    wrap.className = "vpe-sub-cue";
    try {
      if (typeof cue.getCueAsHTML === "function") {
        const source = cue.getCueAsHTML();
        if (source) {
          for (const child of source.childNodes)
            appendCueNode(child, wrap, template);
          return wrap;
        }
      }
    } catch {
      /* fall through to plain text */
    }
    appendCueText(
      wrap,
      String(cue.text || "").replace(/<[^>]*>/g, ""),
      template,
    );
    return wrap;
  }


  Object.assign(VPE, { CUE_TAGS, WORD_PLACEHOLDER, CUE_PLACEHOLDER, wordLookupHref, cueLookupHref, cueWordSegmenter, appendCueWord, appendCueText, appendCueNode, cueToFragment });
})();
