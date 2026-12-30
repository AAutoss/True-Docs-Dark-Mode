(function () {
'use strict';

const CE_SYM = Symbol.for('gddm.colorEngine.v1');
const VALID_ENABLED = new Set(['0', '1']);
const VALID_PRESETS = new Set(['charcoal', 'slate', 'midnight', 'oled']);
const MAX_ACTIVE_TILES = 48;
const MAX_SHADOW_ROOTS = 32;
const MAX_OPS_PER_TILE = 4000;
const EXCLUDED_SEL = '.docs-material-hsv-color-picker,.docs-color-picker,.kix-embeddedobject';
const KIX_SEL = '.kix-appview-editor,.kix-rotatingtilemanager,.kix-pageless-content';
const SHADOW_HOST_SEL = '.navigation-widget,.left-sidebar-container,.docs-material';

const SNAP_BASE = ['globalAlpha', 'globalCompositeOperation', 'filter', 'shadowBlur'];
const SNAP_SHADOW = ['shadowColor', 'shadowOffsetX', 'shadowOffsetY'];
const SNAP_TEXT = ['font', 'textAlign', 'textBaseline', 'direction', 'letterSpacing', 'wordSpacing'];
const SNAP_STROKE = ['lineWidth', 'lineCap', 'lineJoin', 'miterLimit', 'lineDashOffset'];
const ALL_STYLE_PROPS = [].concat(SNAP_BASE, SNAP_SHADOW, SNAP_TEXT, SNAP_STROKE, ['imageSmoothingEnabled']);
const REPLAY_RESET_PROPS = { globalAlpha: 1, globalCompositeOperation: 'source-over', shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0, shadowColor: 'rgba(0, 0, 0, 0)', filter: 'none', imageSmoothingEnabled: true, lineDash: [] };
const SIMPLE_CALLS = ['scale', 'rotate', 'translate', 'transform', 'setTransform', 'resetTransform'];

function expandBox(s, x, y) {
  if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) return;
  if (!s.pathBox) s.pathBox = [x, y, x, y];
  else {
    if (x < s.pathBox[0]) s.pathBox[0] = x;
    if (y < s.pathBox[1]) s.pathBox[1] = y;
    if (x > s.pathBox[2]) s.pathBox[2] = x;
    if (y > s.pathBox[3]) s.pathBox[3] = y;
  }
}

const PATH_UPDATERS = {
  moveTo: (s, a) => { expandBox(s, a[0], a[1]); s.curX = s.subpathStartX = a[0]; s.curY = s.subpathStartY = a[1]; },
  lineTo: (s, a) => { expandBox(s, a[0], a[1]); s.curX = a[0]; s.curY = a[1]; },
  rect: (s, a) => { expandBox(s, a[0], a[1]); expandBox(s, a[0] + a[2], a[1] + a[3]); },
  roundRect: (s, a) => { expandBox(s, a[0], a[1]); expandBox(s, a[0] + a[2], a[1] + a[3]); },
  arc: (s, a) => { const r = Math.abs(a[2]); expandBox(s, a[0] - r, a[1] - r); expandBox(s, a[0] + r, a[1] + r); },
  arcTo: (s, a) => { expandBox(s, a[0], a[1]); expandBox(s, a[2], a[3]); s.curX = a[2]; s.curY = a[3]; },
  ellipse: (s, a) => { const r = Math.max(Math.abs(a[2]), Math.abs(a[3])); expandBox(s, a[0] - r, a[1] - r); expandBox(s, a[0] + r, a[1] + r); },
  bezierCurveTo: (s, a) => { expandBox(s, a[0], a[1]); expandBox(s, a[2], a[3]); expandBox(s, a[4], a[5]); s.curX = a[4]; s.curY = a[5]; },
  quadraticCurveTo: (s, a) => { expandBox(s, a[0], a[1]); expandBox(s, a[2], a[3]); s.curX = a[2]; s.curY = a[3]; }
};

const patchedProtos = new WeakMap(), patchedCanvases = new WeakMap(), patchedElems = new WeakMap();
const patchedPath2Ds = new WeakSet(), path2DBoxes = new WeakMap(), activeInstances = new WeakMap();

function installCanvasEngine(env) {
  const win = env && env.window !== undefined ? env.window : typeof window !== 'undefined' ? window : globalThis;
  const doc = env && env.document !== undefined ? env.document : typeof document !== 'undefined' ? document : null;
  const ce = env && env.colorEngine !== undefined ? env.colorEngine : null;
  if (!ce || typeof ce.transformColor !== 'function') return null;

  const getCtor = (k, g) => (env && env[k]) || (win && win[k]) || g;
  const CanvasCtx2D = getCtor('CanvasRenderingContext2D', typeof CanvasRenderingContext2D !== 'undefined' ? CanvasRenderingContext2D : null);
  if (CanvasCtx2D && activeInstances.has(CanvasCtx2D.prototype)) return activeInstances.get(CanvasCtx2D.prototype);

  const OffscreenCtx2D = getCtor('OffscreenCanvasRenderingContext2D', typeof OffscreenCanvasRenderingContext2D !== 'undefined' ? OffscreenCanvasRenderingContext2D : null);
  const HTMLCanvasCtor = getCtor('HTMLCanvasElement', typeof HTMLCanvasElement !== 'undefined' ? HTMLCanvasElement : null);
  const OffscreenCanvasCtor = getCtor('OffscreenCanvas', typeof OffscreenCanvas !== 'undefined' ? OffscreenCanvas : null);
  const ImageBitmapCtor = getCtor('ImageBitmap', typeof ImageBitmap !== 'undefined' ? ImageBitmap : null);
  const MutationObserverCtor = getCtor('MutationObserver', typeof MutationObserver !== 'undefined' ? MutationObserver : null);
  const ElementCtor = getCtor('Element', typeof Element !== 'undefined' ? Element : null);
  const CSSStyleSheetCtor = getCtor('CSSStyleSheet', typeof CSSStyleSheet !== 'undefined' ? CSSStyleSheet : null);
  const Path2DCtor = getCtor('Path2D', typeof Path2D !== 'undefined' ? Path2D : null);
  const origGetContext = HTMLCanvasCtor && HTMLCanvasCtor.prototype && typeof HTMLCanvasCtor.prototype.getContext === 'function' ? HTMLCanvasCtor.prototype.getContext : null;

  let currentEnabled = false, currentPreset = 'charcoal', currentLightPage = false, currentDimImages = false, isPrinting = false, isReplaying = false;
  const ctxStates = new WeakMap(), bypassCtx = new WeakSet(), tileLogs = new WeakMap();
  const kixCache = new WeakMap(), canvasGen = new WeakMap(), activeTiles = new Set();
  const validReplayCtx = new WeakSet(), invalidReplayCtx = new WeakSet();

  function makeWeakRef(obj) {
    const C = (win && typeof win.WeakRef === 'function' && win.WeakRef) || (typeof WeakRef === 'function' ? WeakRef : null);
    return C && obj && (typeof obj === 'object' || typeof obj === 'function') ? new C(obj) : { deref: () => obj };
  }

  function syncStateFromDom() {
    const root = doc && doc.documentElement;
    if (!root) { currentEnabled = false; currentPreset = 'charcoal'; currentLightPage = false; currentDimImages = false; return; }
    const getA = (a, k) => (typeof root.getAttribute === 'function' ? root.getAttribute(a) : root.dataset && root.dataset[k]);
    const en = getA('data-gddm-enabled', 'gddmEnabled');
    const pr = getA('data-gddm-preset', 'gddmPreset');
    const lp = getA('data-gddm-light-page', 'gddmLightPage');
    const di = getA('data-gddm-dim-images', 'gddmDimImages');
    currentEnabled = VALID_ENABLED.has(en) && en === '1';
    currentPreset = VALID_PRESETS.has(pr) ? pr : 'charcoal';
    currentLightPage = lp === '1';
    currentDimImages = di === '1';
  }

  const isDarkActive = () => currentEnabled && !isPrinting;
  const isCanvasDarkActive = () => currentEnabled && !isPrinting && !currentLightPage;
  const isImageDimActive = () => currentEnabled && !isPrinting && !currentLightPage && currentDimImages;

  function isKixCanvas(canvas) {
    if (!canvas) return false;
    const cached = kixCache.get(canvas);
    if (cached !== undefined) return cached;
    try {
      if (typeof canvas.closest === 'function' && canvas.closest(EXCLUDED_SEL)) {
        if (canvas.isConnected) kixCache.set(canvas, false);
        return false;
      }
      if (canvas.classList && typeof canvas.classList.contains === 'function' && canvas.classList.contains('kix-canvas-tile-content')) {
        kixCache.set(canvas, true);
        return true;
      }
      const conn = Boolean(canvas.isConnected);
      const res = conn && typeof canvas.closest === 'function' && Boolean(canvas.closest(KIX_SEL));
      if (conn) kixCache.set(canvas, res);
      return res;
    } catch (_) { return false; }
  }

  const isVolatileSource = (s) => Boolean(s && ((HTMLCanvasCtor && s instanceof HTMLCanvasCtor) || (OffscreenCanvasCtor && s instanceof OffscreenCanvasCtor) || (typeof s.tagName === 'string' && s.tagName.toUpperCase() === 'CANVAS')));

  function pruneActiveTiles() {
    for (const ref of activeTiles) {
      const c = ref.deref();
      if (!c) { activeTiles.delete(ref); continue; }
      const t = tileLogs.get(c);
      if (t && c.isConnected) t.wasConnected = true;
      if (t && t.wasConnected && !c.isConnected) activeTiles.delete(ref);
    }
    while (activeTiles.size > MAX_ACTIVE_TILES) activeTiles.delete(activeTiles.values().next().value);
  }

  function getOrCreateTileLog(canvas) {
    let tile = tileLogs.get(canvas);
    if (!tile) {
      tile = { ops: [], overflow: false, hasVolatileSource: false, wasConnected: Boolean(canvas.isConnected), initialMatrix: null, ref: makeWeakRef(canvas), ctxRef: null };
      tileLogs.set(canvas, tile);
    } else if (canvas.isConnected) tile.wasConnected = true;
    if (!activeTiles.has(tile.ref)) {
      activeTiles.add(tile.ref);
      if (activeTiles.size > MAX_ACTIVE_TILES) pruneActiveTiles();
    }
    return tile;
  }

  function findHooks(ctx) {
    if (!ctx || typeof ctx !== 'object') return null;
    try {
      let p = Object.getPrototypeOf(ctx);
      while (p) {
        const h = patchedProtos.get(p);
        if (h) return h;
        p = Object.getPrototypeOf(p);
      }
    } catch (_) {}
    return null;
  }

  function isUsableReplayCtx(ctx, hooks) {
    if (!ctx || !hooks) return false;
    if (validReplayCtx.has(ctx)) return true;
    if (invalidReplayCtx.has(ctx)) return false;
    try {
      if (hooks.orig.save && hooks.orig.restore) {
        hooks.orig.save.call(ctx);
        hooks.orig.restore.call(ctx);
      }
      validReplayCtx.add(ctx);
      return true;
    } catch (_) {
      invalidReplayCtx.add(ctx);
      return false;
    }
  }

  function captureMatrix(ctx, st) {
    const c = ctx && ctx.canvas, gen = c ? canvasGen.get(c) || 0 : 0;
    if (st && !st.matrixDirty && st.lastMatrix && st.canvasGen === gen) return st.lastMatrix;
    if (!ctx || typeof ctx.getTransform !== 'function') return null;
    try {
      const m = ctx.getTransform();
      const arr = m ? [m.a || 0, m.b || 0, m.c || 0, m.d || 0, m.e || 0, m.f || 0] : null;
      if (st) { st.lastMatrix = arr; st.matrixDirty = false; st.canvasGen = gen; }
      return arr;
    } catch (_) { return null; }
  }

  function clearTileLog(canvas, ctx, st) {
    const t = tileLogs.get(canvas);
    if (t) { t.ops.length = 0; t.overflow = false; t.hasVolatileSource = false; t.initialMatrix = ctx ? captureMatrix(ctx, st) : null; }
  }

  function getCssScale(ctx, st) {
    const m = captureMatrix(ctx, st), dpr = win && typeof win.devicePixelRatio === 'number' && win.devicePixelRatio > 0 ? win.devicePixelRatio : 1;
    return m ? { cssSx: (Math.hypot(m[0], m[1]) || 1) / dpr, cssSy: (Math.hypot(m[2], m[3]) || 1) / dpr, m } : { cssSx: 1 / dpr, cssSy: 1 / dpr, m: null };
  }

  function getTransformedRectCoverage(ctx, st, canvas, x, y, w, h) {
    if (!canvas || !canvas.width || !canvas.height) return 0;
    const cw = canvas.width, ch = canvas.height, area = cw * ch;
    if (area <= 0) return 0;
    const m = captureMatrix(ctx, st);
    let minX, minY, maxX, maxY;
    if (m) {
      const a = m[0], b = m[1], c = m[2], d = m[3], e = m[4], f = m[5];
      const x1 = a * x + c * y + e, y1 = b * x + d * y + f, x2 = x1 + a * w, y2 = y1 + b * w, x3 = x1 + c * h, y3 = y1 + d * h, x4 = x2 + c * h, y4 = y2 + d * h;
      minX = Math.min(x1, x2, x3, x4); maxX = Math.max(x1, x2, x3, x4);
      minY = Math.min(y1, y2, y3, y4); maxY = Math.max(y1, y2, y3, y4);
    } else {
      minX = Math.min(x, x + w); maxX = Math.max(x, x + w);
      minY = Math.min(y, y + h); maxY = Math.max(y, y + h);
    }
    const cx1 = Math.max(0, minX), cy1 = Math.max(0, minY), cx2 = Math.min(cw, maxX), cy2 = Math.min(ch, maxY);
    return cx2 <= cx1 || cy2 <= cy1 ? 0 : ((cx2 - cx1) * (cy2 - cy1)) / area;
  }

  function isDarkInkColor(raw) {
    if (typeof raw !== 'string') return false;
    const p = ce.parseColor(raw);
    return Boolean(p && p.a !== 0 && ce.relativeLuminance(p) < 0.22);
  }

  function classifyDimensions(ctx, st, w, h, raw, maxGlyphPx) {
    const { cssSx, cssSy } = getCssScale(ctx, st), cssW = Math.abs(w) * cssSx, cssH = Math.abs(h) * cssSy;
    if (Math.min(cssW, cssH) <= 4.5) return 'thin-rule';
    return Math.max(cssW, cssH) <= maxGlyphPx && isDarkInkColor(raw) ? 'glyph-shape' : 'surface';
  }

  function classifyFillPath(ctx, st, raw, pathArg) {
    let box = null;
    if (pathArg && typeof pathArg === 'object') {
      box = path2DBoxes.get(pathArg) || null;
      if (!box) return isDarkInkColor(raw) ? 'glyph-shape' : 'surface';
    } else box = st.pathBox;
    return box ? classifyDimensions(ctx, st, box[2] - box[0], box[3] - box[1], raw, 28) : 'surface';
  }

  function isOpaqueFill(ctx, raw) {
    if ((typeof ctx.globalAlpha === 'number' && ctx.globalAlpha < 0.999) || (ctx.globalCompositeOperation && ctx.globalCompositeOperation !== 'source-over') || typeof raw !== 'string') return false;
    const p = ce.parseColor(raw);
    return Boolean(p && p.a >= 0.999);
  }

  function copyProps(ctx, keys, out) {
    for (let i = 0; i < keys.length; i++) { const k = keys[i], v = ctx[k]; if (v !== undefined) out[k] = v; }
  }

  function sameSnap(a, b) {
    if (!a || !b) return false;
    const ka = Object.keys(a);
    if (ka.length !== Object.keys(b).length) return false;
    for (let i = 0; i < ka.length; i++) {
      const k = ka[i];
      if (k === 'lineDash') {
        const da = a.lineDash, db = b.lineDash;
        if (!db || da.length !== db.length) return false;
        for (let j = 0; j < da.length; j++) if (da[j] !== db[j]) return false;
      } else if (a[k] !== b[k]) return false;
    }
    return true;
  }

  // Mode: 0=base, 1=text, 2=stroke, 3=strokeText, 4=image
  function snapshotStyleProps(ctx, st, mode) {
    const snap = {};
    copyProps(ctx, SNAP_BASE, snap);
    if (snap.shadowBlur) copyProps(ctx, SNAP_SHADOW, snap);
    if (mode === 1 || mode === 3) copyProps(ctx, SNAP_TEXT, snap);
    if (mode === 2 || mode === 3) {
      copyProps(ctx, SNAP_STROKE, snap);
      if (typeof ctx.getLineDash === 'function') {
        try { const d = ctx.getLineDash(); if (Array.isArray(d) && d.length > 0) snap.lineDash = d; } catch (_) {}
      }
    }
    if (mode === 4) copyProps(ctx, ['imageSmoothingEnabled'], snap);
    if (st && sameSnap(snap, st.lastSnap)) return st.lastSnap;
    if (st) st.lastSnap = snap;
    return snap;
  }

  function applyStyleProps(ctx, snap, origSetLineDash) {
    if (!snap) return;
    for (let i = 0; i < ALL_STYLE_PROPS.length; i++) {
      const k = ALL_STYLE_PROPS[i];
      if (snap[k] !== undefined && ctx[k] !== snap[k]) { try { ctx[k] = snap[k]; } catch (_) {} }
    }
    if (snap.lineDash && origSetLineDash) { try { origSetLineDash.call(ctx, snap.lineDash); } catch (_) {} }
  }

  function pushTileOp(tile, ctx, st, op) {
    if (ctx && (!tile.ctxRef || !tile.ctxRef.deref())) {
      const h = findHooks(ctx);
      if (h && isUsableReplayCtx(ctx, h)) tile.ctxRef = makeWeakRef(ctx);
    }
    if (tile.overflow) return;
    if (tile.ops.length === 0 && tile.initialMatrix === null) tile.initialMatrix = captureMatrix(ctx, st);
    if (tile.ops.length >= MAX_OPS_PER_TILE) { tile.overflow = true; tile.ops.length = 0; return; }
    tile.ops.push(op);
  }

  function recordOp(ctx, st, op) {
    if (!isReplaying && isKixCanvas(ctx.canvas)) pushTileOp(getOrCreateTileLog(ctx.canvas), ctx, st, op);
  }

  const runtime = { ce, ctxStates, bypassCtx, isDarkActive, isCanvasDarkActive, isImageDimActive, getPreset: () => currentPreset, isKixCanvas, recordOp, pushTileOp, clearTileLog, getOrCreateTileLog, isReplaying: () => isReplaying, isOpaqueFill, getCssScale, captureMatrix, getTransformedRectCoverage, classifyDimensions, classifyFillPath, isVolatileSource, makeWeakRef, snapshotStyleProps };

  function patchContextPrototype(proto) {
    if (!proto) return null;
    if (patchedProtos.has(proto)) { const ex = patchedProtos.get(proto); ex.setRuntime(runtime); return ex; }
    let rt = runtime;

    const makeAcc = (prop) => {
      const d = Object.getOwnPropertyDescriptor(proto, prop), fb = new WeakMap();
      return { origGet: d && d.get ? d.get : function () { return fb.has(this) ? fb.get(this) : '#000000'; }, origSet: d && d.set ? d.set : function (v) { fb.set(this, v); } };
    };
    const fillAcc = makeAcc('fillStyle'), strokeAcc = makeAcc('strokeStyle');

    function getState(ctx) {
      let s = rt.ctxStates.get(ctx);
      if (!s) {
        let f = '#000000', st = '#000000';
        try { f = fillAcc.origGet.call(ctx) || '#000000'; } catch (_) {}
        try { st = strokeAcc.origGet.call(ctx) || '#000000'; } catch (_) {}
        s = { fillStyle: f, strokeStyle: st, stack: [], pathBox: null, curX: 0, curY: 0, subpathStartX: 0, subpathStartY: 0, hasClip: false, matrixDirty: true, lastMatrix: null, canvasGen: -1, lastSnap: null };
        rt.ctxStates.set(ctx, s);
      }
      return s;
    }

    function wrapStyleProp(prop, acc) {
      Object.defineProperty(proto, prop, {
        configurable: true, enumerable: true,
        get: function () { return getState(this)[prop]; },
        set: function (val) {
          if (rt.bypassCtx.has(this)) { acc.origSet.call(this, val); return; }
          const st = getState(this);
          if (typeof val === 'string') {
            acc.origSet.call(this, val);
            if (val === st[prop] || rt.ce.parseColor(val) !== null) { st[prop] = val; return; }
            try { if (val.trim().toLowerCase() === String(acc.origGet.call(this)).toLowerCase()) st[prop] = val; } catch (_) {}
          } else if (val && typeof val === 'object') {
            acc.origSet.call(this, val);
            st[prop] = val;
          }
        }
      });
    }
    wrapStyleProp('fillStyle', fillAcc);
    wrapStyleProp('strokeStyle', strokeAcc);

    const orig = {};
    const methods = ['save', 'restore', 'reset', 'setLineDash', 'beginPath', 'closePath', 'clip', 'clearRect', 'fillRect', 'strokeRect', 'fillText', 'strokeText', 'fill', 'stroke', 'drawImage', 'putImageData'].concat(SIMPLE_CALLS, Object.keys(PATH_UPDATERS));
    for (let i = 0; i < methods.length; i++) if (typeof proto[methods[i]] === 'function') orig[methods[i]] = proto[methods[i]];

    function withTransformedStyle(ctx, isKix, isStroke, raw, role, drawCall) {
      if (!isKix || !rt.isCanvasDarkActive() || typeof raw !== 'string') return drawCall();
      const tr = rt.ce.transformColor(raw, role, rt.getPreset());
      if (tr === raw) return drawCall();
      const set = isStroke ? strokeAcc.origSet : fillAcc.origSet;
      rt.bypassCtx.add(ctx);
      try { set.call(ctx, tr); } finally { rt.bypassCtx.delete(ctx); }
      try { return drawCall(); } finally {
        rt.bypassCtx.add(ctx);
        try { set.call(ctx, raw); } finally { rt.bypassCtx.delete(ctx); }
      }
    }

    function runDrawOp(ctx, st, name, isStroke, mode, role, raw, args) {
      const isKix = rt.isKixCanvas(ctx.canvas);
      if (isKix && !rt.isReplaying()) {
        const tile = rt.getOrCreateTileLog(ctx.canvas);
        if (!tile.overflow) rt.pushTileOp(tile, ctx, st, { type: 'draw', name, isStroke, role, rawStyle: raw, matrix: rt.captureMatrix(ctx, st), snap: rt.snapshotStyleProps(ctx, st, mode), args });
      }
      return withTransformedStyle(ctx, isKix, isStroke, raw, role, () => orig[name].apply(ctx, args));
    }

    if (orig.save) proto.save = function () {
      const st = getState(this);
      st.stack.push({ fillStyle: st.fillStyle, strokeStyle: st.strokeStyle, hasClip: st.hasClip });
      st.matrixDirty = true;
      rt.recordOp(this, st, { type: 'call', name: 'save', args: [] });
      return orig.save.call(this);
    };

    if (orig.restore) proto.restore = function () {
      const st = getState(this);
      if (st.stack.length > 0) { const sv = st.stack.pop(); st.fillStyle = sv.fillStyle; st.strokeStyle = sv.strokeStyle; st.hasClip = sv.hasClip; }
      const res = orig.restore.call(this);
      st.matrixDirty = true;
      rt.recordOp(this, st, { type: 'call', name: 'restore', args: [], afterMatrix: rt.captureMatrix(this, st) });
      return res;
    };

    if (orig.reset) proto.reset = function () {
      const s = getState(this);
      s.fillStyle = s.strokeStyle = '#000000'; s.stack.length = 0; s.pathBox = null;
      s.curX = s.curY = s.subpathStartX = s.subpathStartY = 0;
      s.hasClip = false; s.matrixDirty = true; s.lastSnap = null;
      if (!rt.isReplaying() && rt.isKixCanvas(this.canvas)) rt.clearTileLog(this.canvas, null, s);
      return orig.reset.call(this);
    };

    for (const name of SIMPLE_CALLS) {
      const fn = orig[name];
      if (fn) proto[name] = function (...args) { const st = getState(this); st.matrixDirty = true; rt.recordOp(this, st, { type: 'call', name, args }); return fn.apply(this, args); };
    }

    if (orig.setLineDash) proto.setLineDash = function (seg) {
      rt.recordOp(this, getState(this), { type: 'call', name: 'setLineDash', args: [Array.isArray(seg) ? seg.slice() : seg] });
      return orig.setLineDash.call(this, seg);
    };

    if (orig.beginPath) proto.beginPath = function () {
      const s = getState(this);
      s.pathBox = null; s.curX = s.curY = s.subpathStartX = s.subpathStartY = 0;
      rt.recordOp(this, s, { type: 'call', name: 'beginPath', args: [] });
      return orig.beginPath.call(this);
    };

    if (orig.closePath) proto.closePath = function () {
      const s = getState(this);
      s.curX = s.subpathStartX; s.curY = s.subpathStartY;
      rt.recordOp(this, s, { type: 'call', name: 'closePath', args: [] });
      return orig.closePath.call(this);
    };

    for (const name of Object.keys(PATH_UPDATERS)) {
      const fn = orig[name], upd = PATH_UPDATERS[name];
      if (fn) proto[name] = function (...args) { const st = getState(this); upd(st, args); rt.recordOp(this, st, { type: 'call', name, args }); return fn.apply(this, args); };
    }

    if (orig.clip) proto.clip = function (...args) {
      const st = getState(this);
      st.hasClip = true;
      if (!rt.isReplaying() && rt.isKixCanvas(this.canvas)) {
        const t = rt.getOrCreateTileLog(this.canvas);
        if (!t.overflow) rt.pushTileOp(t, this, st, { type: 'clip', args, matrix: rt.captureMatrix(this, st) });
      }
      return orig.clip.apply(this, args);
    };

    if (orig.clearRect) proto.clearRect = function (x, y, w, h) {
      if (!rt.isReplaying() && rt.isKixCanvas(this.canvas)) {
        const st = getState(this);
        if (!st.hasClip && rt.getTransformedRectCoverage(this, st, this.canvas, x, y, w, h) >= 0.8) rt.clearTileLog(this.canvas, this, st);
        const t = rt.getOrCreateTileLog(this.canvas);
        if (!t.overflow) rt.pushTileOp(t, this, st, { type: 'call', name: 'clearRect', args: [x, y, w, h], matrix: rt.captureMatrix(this, st) });
      }
      return orig.clearRect.call(this, x, y, w, h);
    };

    if (orig.fillRect) proto.fillRect = function (x, y, w, h) {
      const st = getState(this), raw = st.fillStyle;
      let role = rt.classifyDimensions(this, st, w, h, raw, 20), cov = null;
      if (role === 'surface' && typeof raw === 'string') {
        const p = rt.ce.parseColor(raw), a = typeof this.globalAlpha === 'number' ? this.globalAlpha : 1;
        if (p && p.a * a > 0.05 && p.a * a <= 0.72) {
          cov = rt.getTransformedRectCoverage(this, st, this.canvas, x, y, w, h);
          if (cov < 0.8) role = 'overlay';
        }
      }
      if (!rt.isReplaying() && !st.hasClip && rt.isKixCanvas(this.canvas) && rt.isOpaqueFill(this, raw)) {
        if (cov === null) cov = rt.getTransformedRectCoverage(this, st, this.canvas, x, y, w, h);
        if (cov >= 0.98) rt.clearTileLog(this.canvas, this, st);
      }
      return runDrawOp(this, st, 'fillRect', false, 0, role, raw, [x, y, w, h]);
    };

    if (orig.strokeRect) proto.strokeRect = function (x, y, w, h) { const st = getState(this); return runDrawOp(this, st, 'strokeRect', true, 2, 'stroke', st.strokeStyle, [x, y, w, h]); };
    if (orig.fillText) proto.fillText = function (...args) { const st = getState(this); return runDrawOp(this, st, 'fillText', false, 1, 'text', st.fillStyle, args); };
    if (orig.strokeText) proto.strokeText = function (...args) { const st = getState(this); return runDrawOp(this, st, 'strokeText', true, 3, 'stroke', st.strokeStyle, args); };

    if (orig.fill) proto.fill = function (...args) {
      const st = getState(this), raw = st.fillStyle;
      const pathArg = args.length > 0 && args[0] && typeof args[0] === 'object' ? args[0] : null;
      return runDrawOp(this, st, 'fill', false, 0, rt.classifyFillPath(this, st, raw, pathArg), raw, args);
    };

    if (orig.stroke) proto.stroke = function (...args) {
      const st = getState(this), raw = st.strokeStyle;
      let role = 'stroke';
      if (typeof raw === 'string') {
        const { cssSx, cssSy } = rt.getCssScale(this, st), lw = typeof this.lineWidth === 'number' ? this.lineWidth : 1;
        if (lw * Math.max(cssSx, cssSy) >= 8) {
          const p = rt.ce.parseColor(raw);
          if (p && rt.ce.relativeLuminance(p) > 0.45) role = 'surface';
        }
      }
      return runDrawOp(this, st, 'stroke', true, 2, role, raw, args);
    };

    if (orig.drawImage) proto.drawImage = function (...args) {
      const isKix = rt.isKixCanvas(this.canvas);
      if (!rt.isReplaying() && isKix) {
        const t = rt.getOrCreateTileLog(this.canvas);
        if (rt.isVolatileSource(args[0])) t.hasVolatileSource = true;
        if (!t.overflow) {
          const st = getState(this);
          rt.pushTileOp(t, this, st, { type: 'drawImage', sourceRef: rt.makeWeakRef(args[0]), matrix: rt.captureMatrix(this, st), snap: rt.snapshotStyleProps(this, st, 4), rest: args.slice(1) });
        }
      }
      if (isKix && rt.isImageDimActive()) {
        const prev = this.filter;
        try { this.filter = prev && prev !== 'none' ? prev + ' brightness(0.86)' : 'brightness(0.86)'; } catch (_) {}
        try { return orig.drawImage.apply(this, args); } finally { try { this.filter = prev !== undefined ? prev : 'none'; } catch (_) {} }
      }
      return orig.drawImage.apply(this, args);
    };

    if (orig.putImageData) proto.putImageData = function (...args) {
      if (!rt.isReplaying() && rt.isKixCanvas(this.canvas)) rt.getOrCreateTileLog(this.canvas).hasVolatileSource = true;
      return orig.putImageData.apply(this, args);
    };

    const rec = { orig, origSetFill: fillAcc.origSet, origSetStroke: strokeAcc.origSet, getState, setRuntime: (n) => { rt = n; } };
    patchedProtos.set(proto, rec);
    return rec;
  }

  function patchHTMLCanvasSizing(cProto) {
    if (!cProto) return;
    if (patchedCanvases.has(cProto)) { patchedCanvases.get(cProto).setHandlers(clearTileLog, canvasGen); return; }
    let clearFn = clearTileLog, genMap = canvasGen;
    patchedCanvases.set(cProto, { setHandlers: (fn, gm) => { clearFn = fn; genMap = gm; } });
    for (const prop of ['width', 'height']) {
      const d = Object.getOwnPropertyDescriptor(cProto, prop);
      if (d && typeof d.set === 'function') {
        const origSet = d.set;
        Object.defineProperty(cProto, prop, {
          configurable: true, enumerable: d.enumerable, get: d.get,
          set: function (val) { genMap.set(this, (genMap.get(this) || 0) + 1); clearFn(this); return origSet.call(this, val); }
        });
      }
    }
  }

  function patchPath2DPrototype(pProto) {
    if (!pProto || patchedPath2Ds.has(pProto)) return;
    patchedPath2Ds.add(pProto);
    const boxStates = new WeakMap();
    for (const name of Object.keys(PATH_UPDATERS)) {
      const origFn = pProto[name], upd = PATH_UPDATERS[name];
      if (typeof origFn !== 'function') continue;
      pProto[name] = function (...args) {
        let s = boxStates.get(this);
        if (!s) { s = { pathBox: null }; boxStates.set(this, s); }
        upd(s, args);
        if (s.pathBox) path2DBoxes.set(this, s.pathBox);
        return origFn.apply(this, args);
      };
    }
  }

  if (CanvasCtx2D) patchContextPrototype(CanvasCtx2D.prototype);
  if (OffscreenCtx2D) patchContextPrototype(OffscreenCtx2D.prototype);
  if (HTMLCanvasCtor) patchHTMLCanvasSizing(HTMLCanvasCtor.prototype);
  if (Path2DCtor) patchPath2DPrototype(Path2DCtor.prototype);

  const shadowRoots = new Set(), trackedSR = new WeakSet(), adoptedSR = new WeakSet();
  let sharedSheet = null, shadowText = '';
  if (CSSStyleSheetCtor) { try { sharedSheet = new CSSStyleSheetCtor(); } catch (_) { sharedSheet = null; } }

  function buildShadowCss(presetName) {
    const presets = ce.PRESETS || {}, p = presets[presetName] || presets.charcoal;
    if (!p) return '';
    return ':host{color-scheme:dark;--gm3-sys-color-surface:' + p.workspace + ';--gm3-sys-color-surface-container:' + p.elevated + ';--gm3-sys-color-surface-container-low:' + p.workspace + ';--gm3-sys-color-surface-container-high:' + p.popup + ';--gm3-sys-color-surface-container-highest:' + p.hover + ';--gm3-sys-color-on-surface:' + p.primaryText + ';--gm3-sys-color-on-surface-variant:' + p.secondaryText + ';--gm3-sys-color-outline:' + p.border + ';--gm3-sys-color-outline-variant:' + p.border + ';--gm3-sys-color-primary:' + p.accent + ';--gm3-sys-color-on-primary:#0d1b2a;--gm3-sys-color-secondary-container:#283b56;--gm3-sys-color-on-secondary-container:#c2e7ff;--md-sys-color-surface:' + p.workspace + ';--md-sys-color-on-surface:' + p.primaryText + ';--md-sys-color-on-surface-variant:' + p.secondaryText + ';--md-sys-color-secondary-container:#283b56;--md-sys-color-on-secondary-container:#c2e7ff;background-color:' + p.workspace + ';color:' + p.primaryText + ';}' +
      ':host>div:not([aria-selected="true"]):not(.selected):not(.active):not(.tab-pill),:host>section,.tabs-root,[class*="root"]:not([aria-selected="true"]):not(.selected):not(.active),[class*="panel"]:not([aria-selected="true"]):not(.selected):not(.active),.header,.tabs-header,.tab-list,.navigation-tabs,.document-tabs,[role="tablist"],[role="tree"],header,nav,.container,.surface,.wrapper{background-color:' + p.workspace + '!important;color:' + p.primaryText + '!important;border-color:' + p.border + '!important;}' +
      'button,[role="tab"],[role="button"],[role="treeitem"],.tab-item,.tab-pill{background-color:transparent;color:' + p.primaryText + '!important;}' +
      'button:hover,[role="tab"]:hover,[role="button"]:hover,[role="treeitem"]:hover,.tab-item:hover,.tab-pill:hover{background-color:' + p.hover + '!important;}' +
      ':host>[aria-selected="true"],:host>.selected,:host>.active,[aria-selected="true"],[aria-current="true"],.selected,.active,[data-active="true"],.tab-item.selected,.tab-pill.active{background-color:#283b56!important;color:#c2e7ff!important;}' +
      '[aria-selected="true"] .tab-label,[aria-selected="true"] span,[aria-current="true"] span,.selected span,.active span{color:#c2e7ff!important;}' +
      'button svg,[role="button"] svg,[role="tab"] svg,.tab-icon svg,.icon svg{color:' + p.primaryText + ';fill:currentColor;}' +
      '.docs-icon-img,img.icon{filter:invert(0.88) hue-rotate(180deg) brightness(1.05);}' +
      '.hint,.empty-state,.outline-hint,.subtitle,.secondary,p,[class*="hint"],[class*="empty"]{color:' + p.secondaryText + '!important;}';
  }

  function isTargetShadowHost(host) {
    if (!host) return false;
    try {
      if (typeof host.closest === 'function' && host.closest(SHADOW_HOST_SEL)) return true;
      const b = doc && doc.body;
      return Boolean(!host.isConnected && b && b.classList && typeof b.classList.contains === 'function' && (b.classList.contains('docs-gm') || b.classList.contains('docs-material')));
    } catch (_) { return false; }
  }

  function adoptSheet(sr) {
    if (!sr) return;
    if (!trackedSR.has(sr)) {
      trackedSR.add(sr);
      shadowRoots.add(makeWeakRef(sr));
      if (shadowRoots.size > MAX_SHADOW_ROOTS) {
        for (const ref of shadowRoots) { const s = ref.deref(); if (!s || !s.host) shadowRoots.delete(ref); }
        while (shadowRoots.size > MAX_SHADOW_ROOTS) shadowRoots.delete(shadowRoots.values().next().value);
      }
    }
    if (!sharedSheet || adoptedSR.has(sr)) return;
    try {
      const sheets = sr.adoptedStyleSheets;
      if (sheets && typeof sheets.length === 'number') {
        adoptedSR.add(sr);
        sr.adoptedStyleSheets = Array.prototype.slice.call(sheets).concat(sharedSheet);
      }
    } catch (_) {}
  }

  function scanExistingShadowRoots() {
    if (!doc || typeof doc.querySelectorAll !== 'function') return;
    try {
      const cs = doc.querySelectorAll('.navigation-widget,.left-sidebar-container');
      for (let i = 0; i < cs.length; i++) {
        const c = cs[i];
        if (c && c.shadowRoot) adoptSheet(c.shadowRoot);
        if (c && typeof c.querySelectorAll === 'function') {
          const kids = c.querySelectorAll('*');
          for (let j = 0; j < kids.length; j++) if (kids[j] && kids[j].shadowRoot) adoptSheet(kids[j].shadowRoot);
        }
      }
    } catch (_) {}
  }

  function updateShadowStyles() {
    const next = isDarkActive() ? buildShadowCss(currentPreset) : '';
    if (next !== shadowText) {
      shadowText = next;
      if (sharedSheet && typeof sharedSheet.replaceSync === 'function') { try { sharedSheet.replaceSync(next); } catch (_) {} }
    }
  }

  function patchAttachShadow(eProto) {
    if (!eProto || typeof eProto.attachShadow !== 'function') return;
    const h = (host, sr) => { if (sr && isTargetShadowHost(host)) adoptSheet(sr); };
    if (patchedElems.has(eProto)) { patchedElems.get(eProto).setHandler(h); return; }
    let cur = h;
    patchedElems.set(eProto, { setHandler: (fn) => { cur = fn; } });
    const orig = eProto.attachShadow;
    eProto.attachShadow = function (...args) {
      const sr = orig.apply(this, args);
      try { cur(this, sr); } catch (_) {}
      return sr;
    };
  }
  if (ElementCtor) patchAttachShadow(ElementCtor.prototype);

  const isDetachedPermittedTile = (c, tile) => c.isConnected || (!(tile && tile.wasConnected) && Boolean(c.classList && typeof c.classList.contains === 'function' && c.classList.contains('kix-canvas-tile-content')));

  function resolveReplayCtx(canvas, tile) {
    let direct = null;
    try { direct = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null; } catch (_) { return null; }
    if (!direct) return null;
    const directHooks = findHooks(direct);
    if (!directHooks) return null;
    if (isUsableReplayCtx(direct, directHooks)) {
      tile.ctxRef = makeWeakRef(direct);
      return { ctx: direct, hooks: directHooks };
    }
    // Proxy-wrapped context (e.g. Grammarly) failed native brand check: try cached real ctx first, then origGetContext
    const cached = tile.ctxRef && tile.ctxRef.deref();
    if (cached && cached !== direct) {
      const ch = findHooks(cached);
      if (ch && isUsableReplayCtx(cached, ch)) return { ctx: cached, hooks: ch };
    }
    if (origGetContext) {
      let c = null;
      try { c = origGetContext.call(canvas, '2d'); } catch (_) { c = null; }
      if (c && c !== direct && c !== cached) {
        const oh = findHooks(c);
        if (oh && isUsableReplayCtx(c, oh)) { tile.ctxRef = makeWeakRef(c); return { ctx: c, hooks: oh }; }
      }
    }
    return null;
  }

  function replayTile(canvas) {
    const tile = tileLogs.get(canvas);
    if (!tile || tile.overflow || tile.hasVolatileSource || !isDetachedPermittedTile(canvas, tile)) return false;
    if (!canvas.width || !canvas.height || tile.ops.length === 0) return true;
    const ops = tile.ops;
    for (let i = 0; i < ops.length; i++) {
      if (ops[i].type === 'drawImage') {
        const s = ops[i].sourceRef.deref();
        if (!s || (ImageBitmapCtor && s instanceof ImageBitmapCtor && (!s.width || !s.height))) return false;
      }
    }

    const resolved = resolveReplayCtx(canvas, tile);
    if (!resolved) return false;
    const { ctx, hooks } = resolved;

    const { orig, origSetFill, origSetStroke, getState } = hooks;
    const st = getState(ctx), savedFill = st.fillStyle, savedStroke = st.strokeStyle;
    const applyMat = (m) => { if (m && orig.setTransform) orig.setTransform.call(ctx, m[0], m[1], m[2], m[3], m[4], m[5]); };

    isReplaying = true;
    let extraDepth = 0, didSave = false, prevShadow = false, prevDash = false;
    try {
      if (orig.save) { orig.save.call(ctx); didSave = true; }
      applyStyleProps(ctx, REPLAY_RESET_PROPS, orig.setLineDash);
      if (orig.resetTransform) orig.resetTransform.call(ctx); else if (orig.setTransform) orig.setTransform.call(ctx, 1, 0, 0, 1, 0, 0);
      if (orig.clearRect) orig.clearRect.call(ctx, 0, 0, canvas.width, canvas.height);
      applyMat(tile.initialMatrix);

      const dark = isCanvasDarkActive(), dimImg = isImageDimActive();
      for (let i = 0; i < ops.length; i++) {
        const op = ops[i];
        if (op.type === 'call') {
          if (op.name === 'restore') {
            if (extraDepth > 0) { if (orig.restore) orig.restore.call(ctx); extraDepth--; prevShadow = prevDash = true; }
            else applyMat(op.afterMatrix);
          } else {
            if (op.name === 'clearRect') applyMat(op.matrix);
            if (orig[op.name]) orig[op.name].apply(ctx, op.args);
            if (op.name === 'save') extraDepth++;
          }
        } else if (op.type === 'clip') {
          applyMat(op.matrix);
          if (orig.clip) orig.clip.apply(ctx, op.args);
        } else {
          const snap = op.snap;
          if (prevShadow && (!snap || !snap.shadowBlur)) { ctx.shadowBlur = ctx.shadowOffsetX = ctx.shadowOffsetY = 0; ctx.shadowColor = 'rgba(0, 0, 0, 0)'; }
          if (prevDash && (!snap || !snap.lineDash) && orig.setLineDash) orig.setLineDash.call(ctx, []);
          applyStyleProps(ctx, snap, orig.setLineDash);
          prevShadow = Boolean(snap && snap.shadowBlur);
          prevDash = Boolean(snap && snap.lineDash);
          applyMat(op.matrix);

          if (op.type === 'drawImage') {
            const src = op.sourceRef.deref();
            if (!src) return false;
            if (dimImg && orig.drawImage) {
              const prev = ctx.filter;
              try { ctx.filter = prev && prev !== 'none' ? prev + ' brightness(0.86)' : 'brightness(0.86)'; } catch (_) {}
              try { orig.drawImage.apply(ctx, [src].concat(op.rest)); } finally { try { ctx.filter = prev !== undefined ? prev : 'none'; } catch (_) {} }
            } else if (orig.drawImage) orig.drawImage.apply(ctx, [src].concat(op.rest));
          } else if (op.type === 'draw') {
            const raw = op.rawStyle;
            const applied = dark && typeof raw === 'string' ? ce.transformColor(raw, op.role, currentPreset) : raw;
            const set = op.isStroke ? origSetStroke : origSetFill;
            bypassCtx.add(ctx);
            try { set.call(ctx, applied); } finally { bypassCtx.delete(ctx); }
            if (orig[op.name]) orig[op.name].apply(ctx, op.args);
          }
        }
      }
      return true;
    } catch (_) { return false; } finally {
      try {
        while (extraDepth > 0 && orig.restore) { orig.restore.call(ctx); extraDepth--; }
        if (didSave && orig.restore) orig.restore.call(ctx);
      } catch (_) {}
      st.fillStyle = savedFill; st.strokeStyle = savedStroke; st.matrixDirty = true;
      bypassCtx.add(ctx);
      try { origSetFill.call(ctx, savedFill); origSetStroke.call(ctx, savedStroke); } catch (_) {} finally { bypassCtx.delete(ctx); }
      isReplaying = false;
    }
  }

  function triggerFallbackNudge() {
    try {
      const Evt = (win && win.Event) || (typeof Event !== 'undefined' ? Event : null);
      if (!Evt) return;
      if (win && typeof win.dispatchEvent === 'function') win.dispatchEvent(new Evt('resize'));
      const ed = doc && typeof doc.querySelector === 'function' ? doc.querySelector('.kix-appview-editor') : null;
      if (ed && typeof ed.dispatchEvent === 'function') ed.dispatchEvent(new Evt('scroll'));
    } catch (_) {}
  }

  function replayAllActiveTiles() {
    pruneActiveTiles();
    let fb = false;
    for (const ref of activeTiles) {
      const c = ref.deref();
      if (!c || !isDetachedPermittedTile(c, tileLogs.get(c))) { activeTiles.delete(ref); continue; }
      if (!replayTile(c)) fb = true;
    }
    if (fb) triggerFallbackNudge();
  }

  syncStateFromDom();
  updateShadowStyles();
  scanExistingShadowRoots();

  const handleDomReady = () => scanExistingShadowRoots();
  if (doc && typeof doc.addEventListener === 'function' && doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', handleDomReady, { once: true });

  let observer = null;
  if (MutationObserverCtor && doc && doc.documentElement) {
    observer = new MutationObserverCtor(() => {
      const pe = currentEnabled, pp = currentPreset, pl = currentLightPage, pd = currentDimImages;
      syncStateFromDom();
      if (currentEnabled !== pe || currentPreset !== pp || currentLightPage !== pl || currentDimImages !== pd) {
        updateShadowStyles();
        if (shadowRoots.size === 0) scanExistingShadowRoots();
        replayAllActiveTiles();
      }
    });
    observer.observe(doc.documentElement, { attributes: true, attributeFilter: ['data-gddm-enabled', 'data-gddm-preset', 'data-gddm-light-page', 'data-gddm-dim-images'] });
  }

  const setPrinting = (next) => { if (next !== isPrinting) { isPrinting = next; updateShadowStyles(); replayAllActiveTiles(); } };
  const onBeforePrint = () => setPrinting(true), onAfterPrint = () => setPrinting(false), onPrintMedia = (e) => setPrinting(Boolean(e && e.matches));

  let printMql = null;
  if (win && typeof win.addEventListener === 'function') { win.addEventListener('beforeprint', onBeforePrint); win.addEventListener('afterprint', onAfterPrint); }
  if (win && typeof win.matchMedia === 'function') {
    try {
      printMql = win.matchMedia('print');
      if (printMql && typeof printMql.addEventListener === 'function') printMql.addEventListener('change', onPrintMedia);
      else if (printMql && typeof printMql.addListener === 'function') printMql.addListener(onPrintMedia);
    } catch (_) {}
  }

  function destroy() {
    if (CanvasCtx2D) activeInstances.delete(CanvasCtx2D.prototype);
    if (observer) { observer.disconnect(); observer = null; }
    if (doc && typeof doc.removeEventListener === 'function') doc.removeEventListener('DOMContentLoaded', handleDomReady);
    if (win && typeof win.removeEventListener === 'function') { win.removeEventListener('beforeprint', onBeforePrint); win.removeEventListener('afterprint', onAfterPrint); }
    if (printMql) {
      if (typeof printMql.removeEventListener === 'function') printMql.removeEventListener('change', onPrintMedia);
      else if (typeof printMql.removeListener === 'function') printMql.removeListener(onPrintMedia);
    }
    shadowText = '';
    if (sharedSheet && typeof sharedSheet.replaceSync === 'function') { try { sharedSheet.replaceSync(''); } catch (_) {} }
  }

  const instance = {
    isDarkActive, isKixCanvas, replayAllActiveTiles,
    getStateForTest: () => ({ enabled: currentEnabled, preset: currentPreset, lightPage: currentLightPage, dimImages: currentDimImages, isPrinting, activeTileCount: activeTiles.size, shadowRootCount: shadowRoots.size }),
    getTileLogForTest: (c) => tileLogs.get(c),
    getShadowSheetTextForTest: () => shadowText,
    getShadowSheetForTest: () => sharedSheet,
    destroy
  };
  if (CanvasCtx2D) activeInstances.set(CanvasCtx2D.prototype, instance);
  return instance;
}

const handedOff = globalThis[CE_SYM];
if (CE_SYM in globalThis) delete globalThis[CE_SYM];
if (typeof module === 'object' && module && typeof module.exports === 'object') module.exports = { installCanvasEngine };
else if (handedOff) installCanvasEngine({ window: typeof window !== 'undefined' ? window : globalThis, document: typeof document !== 'undefined' ? document : null, colorEngine: handedOff });
})();
