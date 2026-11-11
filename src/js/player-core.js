(() => {
  const VPE = globalThis.__VPE__;
  const { debounce } = VPE;

  function Player(video, ui, opts) {
    this.v = video;
    this.ui = ui;
    this.key = opts.key;
    this.fileName = opts.fileName;
    this.size = opts.size;
    this.saved = opts.saved;
    this.settings = opts.settings || {};
    this.settingsChain = Promise.resolve();
    this.savePositions = this.settings.savePositions !== false;
    this.saveEveryMs = opts.saveIntervalMs;
    this.audioLanguage = String(
      this.settings.audioLanguage || "",
    ).toLowerCase();
    this.audioPrefApplied = false;
    this.audioBound = false;
    this.subtitleLanguage = String(
      this.settings.subtitleLanguage || "",
    ).toLowerCase();
    this.wordLookupUrl = String(this.settings.wordLookupUrl || "");
    this.subtitleDelay = Number(this.settings.subtitleDelay || 0);
    if (!Number.isFinite(this.subtitleDelay)) this.subtitleDelay = 0;
    this.activeSubtitle = null;
    this.subtitlesBound = false;
    this.subtitleTouched = false;
    this.externalSubs = new Map();
    this.subCueHandler = () => this.updateSubtitleText();
    this.subCueKey = null;

    this.dragging = false;
    this.suppressSeekPaint = false;
    this.suppressStageClickUntil = 0;
    this.contextReturnFocus = null;
    this.idleTimer = 0;
    this.pointerNear = false;
    this.zoneTop = null;
    this.seekTop = 0;
    this.seekBottom = 0;
    this.lastPointer = null;

    this.volCarry = 0;
    this.rateCarry = 0;

    this.thumbCache = new Map();
    this.thumbVideo = null;
    this.thumbPending = null;
    this.thumbInflight = null;
    this.thumbFetches = 0;
    this.previewT = 0;

    this.savePosition = debounce(() => this.persist(), 400);
    this.pushSettings = debounce(() => this.persistSettings(), 600);
  }

  VPE.Player = Player;
})();
