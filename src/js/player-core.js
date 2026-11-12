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
    // Per-file choices ride on the resume record: a video resumes with the
    // speed and audio track it was last played with, falling back to the
    // global defaults when there is no record (or it is stale).
    if (this.saved && Number.isFinite(this.saved.speed)) {
      this.savedSpeed = this.saved.speed;
    } else {
      this.savedSpeed = null;
    }
    if (this.saved && this.saved.audio) {
      this.savedAudio = String(this.saved.audio).toLowerCase();
      this.audioLanguage = this.savedAudio;
    } else {
      this.savedAudio = null;
    }
    this.audioPrefApplied = false;
    this.audioBound = false;
    this.subtitleLanguage = String(
      this.settings.subtitleLanguage || "",
    ).toLowerCase();
    this.wordLookupUrl = String(this.settings.wordLookupUrl || "");
    this.cueLookupUrl = String(this.settings.cueLookupUrl || "");
    this.cueListFontSize = Math.min(
      22,
      Math.max(10, Number(this.settings.cueListFontSize) || 12),
    );
    this.subtitleDelay = Number(this.settings.subtitleDelay || 0);
    if (!Number.isFinite(this.subtitleDelay)) this.subtitleDelay = 0;
    if (this.saved && Number.isFinite(this.saved.subDelay)) {
      this.subtitleDelay = this.saved.subDelay;
    }
    this.seekStep = Math.min(300, Math.max(1, Number(this.settings.seekStep) || 5));
    this.skipStep = Math.min(300, Math.max(1, Number(this.settings.skipStep) || 10));
    this.timeDisplay = String(this.settings.timeDisplay || 'elapsed-total');
    this.pinned = !!this.settings.pinned;
    this.contextSubtitleOpen = false;
    // Per-session subtitle tweaks (size/position) that override the global
    // popup settings for this video only.
    this.subSession = { fontSize: null, bottom: null };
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
