(function () {
  'use strict';

  const COLOR_ENGINE_SYMBOL = Symbol.for('gddm.colorEngine.v1');
  const VALID_ENABLED = new Set(['0', '1']);
  const VALID_PRESETS = new Set(['charcoal', 'slate', 'midnight']);
  const MAX_ACTIVE_TILES = 24;
  const MAX_SHADOW_ROOTS = 32;
  const MAX_OPS_PER_TILE = 4000;
  const EXCLUDED_SELECTOR = '.docs-material-hsv-color-picker, .docs-color-picker, .kix-embeddedobject';
  const KIX_CONTAINER_SELECTOR = '.kix-appview-editor, .kix-rotatingtilemanager, .kix-pageless-content';
  const SHADOW_HOST_SELECTOR = '.navigation-widget, .left-sidebar-container, .docs-material';

  const patchedPrototypes = new WeakMap();
  const patchedCanvasPrototypes = new WeakMap();
  const patchedElementPrototypes = new WeakMap();
  const patchedPath2DPrototypes = new WeakSet();
  const path2DBoxes = new WeakMap();
  const activeInstances = new WeakMap();

  function installCanvasEngine(env) {
    const win = env && env.window !== undefined ? env.window : typeof window !== 'undefined' ? window : globalThis;
    const doc = env && env.document !== undefined ? env.document : typeof document !== 'undefined' ? document : null;
    const colorEngine = env && env.colorEngine !== undefined ? env.colorEngine : null;

    if (!colorEngine || typeof colorEngine.transformColor !== 'function') {
      return null;
    }

    const CanvasCtx2D =
      (env && env.CanvasRenderingContext2D) ||
      (win && win.CanvasRenderingContext2D) ||
      (typeof CanvasRenderingContext2D !== 'undefined' ? CanvasRenderingContext2D : null);

    if (CanvasCtx2D && activeInstances.has(CanvasCtx2D.prototype)) {
      return activeInstances.get(CanvasCtx2D.prototype);
    }

    const OffscreenCtx2D =
      (env && env.OffscreenCanvasRenderingContext2D) ||
      (win && win.OffscreenCanvasRenderingContext2D) ||
      (typeof OffscreenCanvasRenderingContext2D !== 'undefined' ? OffscreenCanvasRenderingContext2D : null);

    const HTMLCanvasCtor =
      (env && env.HTMLCanvasElement) ||
      (win && win.HTMLCanvasElement) ||
      (typeof HTMLCanvasElement !== 'undefined' ? HTMLCanvasElement : null);

    const OffscreenCanvasCtor =
      (env && env.OffscreenCanvas) ||
      (win && win.OffscreenCanvas) ||
      (typeof OffscreenCanvas !== 'undefined' ? OffscreenCanvas : null);

    const MutationObserverCtor =
      (env && env.MutationObserver) ||
      (win && win.MutationObserver) ||
      (typeof MutationObserver !== 'undefined' ? MutationObserver : null);

    const ElementCtor =
      (env && env.Element) ||
      (win && win.Element) ||
      (typeof Element !== 'undefined' ? Element : null);

    const CSSStyleSheetCtor =
      (env && env.CSSStyleSheet) ||
      (win && win.CSSStyleSheet) ||
      (typeof CSSStyleSheet !== 'undefined' ? CSSStyleSheet : null);

    const Path2DCtor =
      (env && env.Path2D) ||
      (win && win.Path2D) ||
      (typeof Path2D !== 'undefined' ? Path2D : null);

    const raf =
      (env && env.requestAnimationFrame) ||
      (win && typeof win.requestAnimationFrame === 'function' ? win.requestAnimationFrame.bind(win) : null);

    const WeakRefCtor = typeof WeakRef === 'function' ? WeakRef : null;

    let currentEnabled = false;
    let currentPreset = 'charcoal';
    let isPrinting = false;
    let isReplaying = false;
    let pendingRafId = null;

    const contextStates = new WeakMap();
    const bypassingContexts = new WeakSet();
    const tileLogs = new WeakMap();
    const activeTiles = new Set(); // Set<WeakRef<HTMLCanvasElement>>

    function makeWeakRef(obj) {
      if (WeakRefCtor && obj && (typeof obj === 'object' || typeof obj === 'function')) {
        return new WeakRefCtor(obj);
      }
      return { deref: () => obj };
    }

    function syncStateFromDom() {
      const root = doc && doc.documentElement;
      if (!root) {
        currentEnabled = false;
        currentPreset = 'charcoal';
        return;
      }
      const rawEnabled =
        typeof root.getAttribute === 'function'
          ? root.getAttribute('data-gddm-enabled')
          : root.dataset && root.dataset.gddmEnabled;
      const rawPreset =
        typeof root.getAttribute === 'function'
          ? root.getAttribute('data-gddm-preset')
          : root.dataset && root.dataset.gddmPreset;

      currentEnabled = VALID_ENABLED.has(rawEnabled) && rawEnabled === '1';
      currentPreset = VALID_PRESETS.has(rawPreset) ? rawPreset : 'charcoal';
    }

    function isDarkActive() {
      return currentEnabled && !isPrinting;
    }

    function isKixCanvas(canvas) {
      if (!canvas) return false;
      try {
        if (typeof canvas.closest === 'function' && canvas.closest(EXCLUDED_SELECTOR)) {
          return false;
        }
        if (canvas.classList && typeof canvas.classList.contains === 'function' && canvas.classList.contains('kix-canvas-tile-content')) {
          return true;
        }
        if (canvas.isConnected && typeof canvas.closest === 'function' && canvas.closest(KIX_CONTAINER_SELECTOR)) {
          return true;
        }
      } catch (_) {
        return false;
      }
      return false;
    }

    function isVolatileSource(source) {
      if (!source) return false;
      if (HTMLCanvasCtor && source instanceof HTMLCanvasCtor) return true;
      if (OffscreenCanvasCtor && source instanceof OffscreenCanvasCtor) return true;
      if (typeof source.tagName === 'string' && source.tagName.toUpperCase() === 'CANVAS') return true;
      return false;
    }

    function pruneActiveTiles() {
      for (const ref of activeTiles) {
        const canvas = ref.deref();
        if (!canvas) {
          activeTiles.delete(ref);
          continue;
        }
        const tile = tileLogs.get(canvas);
        if (tile && canvas.isConnected) {
          tile.wasConnected = true;
        }
        if (tile && tile.wasConnected && !canvas.isConnected) {
          activeTiles.delete(ref);
        }
      }
      while (activeTiles.size > MAX_ACTIVE_TILES) {
        const oldest = activeTiles.values().next().value;
        activeTiles.delete(oldest);
      }
    }

    function getOrCreateTileLog(canvas) {
      let tile = tileLogs.get(canvas);
      if (!tile) {
        tile = {
          ops: [],
          overflow: false,
          hasVolatileSource: false,
          wasConnected: Boolean(canvas.isConnected),
          ref: makeWeakRef(canvas)
        };
        tileLogs.set(canvas, tile);
      } else if (canvas.isConnected) {
        tile.wasConnected = true;
      }
      if (!activeTiles.has(tile.ref)) {
        activeTiles.add(tile.ref);
        if (activeTiles.size > MAX_ACTIVE_TILES) {
          pruneActiveTiles();
        }
      }
      return tile;
    }

    function clearTileLog(canvas) {
      const tile = tileLogs.get(canvas);
      if (tile) {
        tile.ops.length = 0;
        tile.overflow = false;
        tile.hasVolatileSource = false;
      }
    }

    function getTransformScale(ctx) {
      if (typeof ctx.getTransform === 'function') {
        try {
          const m = ctx.getTransform();
          if (m) {
            const sx = Math.hypot(m.a || 0, m.b || 0);
            const sy = Math.hypot(m.c || 0, m.d || 0);
            return { sx: sx || 1, sy: sy || 1, m };
          }
        } catch (_) {
          // ignore
        }
      }
      return { sx: 1, sy: 1, m: null };
    }

    function getCssScale(ctx) {
      const { sx, sy, m } = getTransformScale(ctx);
      const dpr = win && typeof win.devicePixelRatio === 'number' && win.devicePixelRatio > 0
        ? win.devicePixelRatio
        : 1;
      return {
        cssSx: sx / dpr,
        cssSy: sy / dpr,
        dpr,
        sx,
        sy,
        m
      };
    }

    function getTransformedRectCoverage(ctx, canvas, x, y, w, h) {
      if (!canvas || !canvas.width || !canvas.height) return 0;
      const cw = canvas.width;
      const ch = canvas.height;
      const canvasArea = cw * ch;
      if (canvasArea <= 0) return 0;

      const { m } = getTransformScale(ctx);
      let minX, minY, maxX, maxY;
      if (m) {
        const pts = [
          [x, y],
          [x + w, y],
          [x, y + h],
          [x + w, y + h]
        ];
        minX = Infinity;
        minY = Infinity;
        maxX = -Infinity;
        maxY = -Infinity;
        for (let i = 0; i < 4; i++) {
          const px = pts[i][0];
          const py = pts[i][1];
          const tx = (m.a || 0) * px + (m.c || 0) * py + (m.e || 0);
          const ty = (m.b || 0) * px + (m.d || 0) * py + (m.f || 0);
          if (tx < minX) minX = tx;
          if (ty < minY) minY = ty;
          if (tx > maxX) maxX = tx;
          if (ty > maxY) maxY = ty;
        }
      } else {
        minX = Math.min(x, x + w);
        maxX = Math.max(x, x + w);
        minY = Math.min(y, y + h);
        maxY = Math.max(y, y + h);
      }

      const cx1 = Math.max(0, minX);
      const cy1 = Math.max(0, minY);
      const cx2 = Math.min(cw, maxX);
      const cy2 = Math.min(ch, maxY);
      if (cx2 <= cx1 || cy2 <= cy1) return 0;
      return ((cx2 - cx1) * (cy2 - cy1)) / canvasArea;
    }

    function isDarkInkColor(rawStyle) {
      if (typeof rawStyle !== 'string') return false;
      const parsed = colorEngine.parseColor(rawStyle);
      if (!parsed || parsed.a === 0) return false;
      return colorEngine.relativeLuminance(parsed) < 0.22;
    }

    function classifyDimensions(ctx, w, h, rawStyle, maxGlyphPx) {
      const { cssSx, cssSy } = getCssScale(ctx);
      const cssW = Math.abs(w) * cssSx;
      const cssH = Math.abs(h) * cssSy;
      if (Math.min(cssW, cssH) <= 4.5) return 'thin-rule';
      if (Math.max(cssW, cssH) <= maxGlyphPx && isDarkInkColor(rawStyle)) return 'glyph-shape';
      return 'surface';
    }

    function classifyFillRect(ctx, x, y, w, h, rawStyle) {
      return classifyDimensions(ctx, w, h, rawStyle, 20);
    }

    function classifyFillPath(ctx, state, rawStyle, pathArg) {
      let box = null;
      if (pathArg && typeof pathArg === 'object') {
        box = path2DBoxes.get(pathArg) || null;
        if (!box) {
          return isDarkInkColor(rawStyle) ? 'glyph-shape' : 'surface';
        }
      } else {
        box = state.pathBox;
      }
      if (!box) return 'surface';
      return classifyDimensions(ctx, box[2] - box[0], box[3] - box[1], rawStyle, 28);
    }

    function isOpaqueFill(ctx, rawStyle) {
      if (typeof ctx.globalAlpha === 'number' && ctx.globalAlpha < 0.999) return false;
      if (ctx.globalCompositeOperation && ctx.globalCompositeOperation !== 'source-over') return false;
      if (typeof rawStyle !== 'string') return false;
      const parsed = colorEngine.parseColor(rawStyle);
      return Boolean(parsed && parsed.a >= 0.999);
    }

    function expandBox(state, x, y) {
      if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) return;
      if (!state.pathBox) {
        state.pathBox = [x, y, x, y];
      } else {
        if (x < state.pathBox[0]) state.pathBox[0] = x;
        if (y < state.pathBox[1]) state.pathBox[1] = y;
        if (x > state.pathBox[2]) state.pathBox[2] = x;
        if (y > state.pathBox[3]) state.pathBox[3] = y;
      }
    }

    function snapshotStyleProps(ctx) {
      return {
        font: ctx.font,
        textAlign: ctx.textAlign,
        textBaseline: ctx.textBaseline,
        direction: ctx.direction,
        globalAlpha: ctx.globalAlpha,
        globalCompositeOperation: ctx.globalCompositeOperation,
        lineWidth: ctx.lineWidth,
        lineCap: ctx.lineCap,
        lineJoin: ctx.lineJoin,
        miterLimit: ctx.miterLimit,
        lineDashOffset: ctx.lineDashOffset
      };
    }

    function applyStyleProps(ctx, snap) {
      if (!snap) return;
      if (snap.font !== undefined) ctx.font = snap.font;
      if (snap.textAlign !== undefined) ctx.textAlign = snap.textAlign;
      if (snap.textBaseline !== undefined) ctx.textBaseline = snap.textBaseline;
      if (snap.direction !== undefined) ctx.direction = snap.direction;
      if (snap.globalAlpha !== undefined) ctx.globalAlpha = snap.globalAlpha;
      if (snap.globalCompositeOperation !== undefined) ctx.globalCompositeOperation = snap.globalCompositeOperation;
      if (snap.lineWidth !== undefined) ctx.lineWidth = snap.lineWidth;
      if (snap.lineCap !== undefined) ctx.lineCap = snap.lineCap;
      if (snap.lineJoin !== undefined) ctx.lineJoin = snap.lineJoin;
      if (snap.miterLimit !== undefined) ctx.miterLimit = snap.miterLimit;
      if (snap.lineDashOffset !== undefined) ctx.lineDashOffset = snap.lineDashOffset;
    }

    function recordOp(ctx, op) {
      if (isReplaying) return;
      const canvas = ctx.canvas;
      if (!isKixCanvas(canvas)) return;
      const tile = getOrCreateTileLog(canvas);
      if (tile.overflow) return;
      if (tile.ops.length >= MAX_OPS_PER_TILE) {
        tile.overflow = true;
        return;
      }
      tile.ops.push(op);
    }

    const runtime = {
      colorEngine,
      contextStates,
      bypassingContexts,
      isDarkActive,
      getPreset: () => currentPreset,
      isKixCanvas,
      recordOp,
      clearTileLog,
      getOrCreateTileLog,
      isReplaying: () => isReplaying,
      isOpaqueFill,
      getCssScale,
      getTransformedRectCoverage,
      classifyFillRect,
      classifyFillPath,
      isVolatileSource,
      makeWeakRef,
      snapshotStyleProps
    };

    function patchContextPrototype(proto) {
      if (!proto) return null;
      if (patchedPrototypes.has(proto)) {
        const existing = patchedPrototypes.get(proto);
        existing.setRuntime(runtime);
        return existing;
      }

      let rt = runtime;

      const origFillDesc = Object.getOwnPropertyDescriptor(proto, 'fillStyle');
      const origStrokeDesc = Object.getOwnPropertyDescriptor(proto, 'strokeStyle');
      const fallbackNativeFill = new WeakMap();
      const fallbackNativeStroke = new WeakMap();

      const origGetFill = origFillDesc && origFillDesc.get
        ? origFillDesc.get
        : function () { return fallbackNativeFill.has(this) ? fallbackNativeFill.get(this) : '#000000'; };
      const origSetFill = origFillDesc && origFillDesc.set
        ? origFillDesc.set
        : function (v) { fallbackNativeFill.set(this, v); };

      const origGetStroke = origStrokeDesc && origStrokeDesc.get
        ? origStrokeDesc.get
        : function () { return fallbackNativeStroke.has(this) ? fallbackNativeStroke.get(this) : '#000000'; };
      const origSetStroke = origStrokeDesc && origStrokeDesc.set
        ? origStrokeDesc.set
        : function (v) { fallbackNativeStroke.set(this, v); };

      function getState(ctx) {
        let s = rt.contextStates.get(ctx);
        if (!s) {
          let initialFill = '#000000';
          let initialStroke = '#000000';
          try { initialFill = origGetFill.call(ctx) || '#000000'; } catch (_) { /* ignore */ }
          try { initialStroke = origGetStroke.call(ctx) || '#000000'; } catch (_) { /* ignore */ }
          s = {
            fillStyle: initialFill,
            strokeStyle: initialStroke,
            stack: [],
            pathBox: null,
            curX: 0,
            curY: 0,
            subpathStartX: 0,
            subpathStartY: 0
          };
          rt.contextStates.set(ctx, s);
        }
        return s;
      }

      Object.defineProperty(proto, 'fillStyle', {
        configurable: true,
        enumerable: true,
        get: function () {
          return getState(this).fillStyle;
        },
        set: function (val) {
          if (rt.bypassingContexts.has(this)) {
            origSetFill.call(this, val);
            return;
          }
          const state = getState(this);
          let prevNative;
          try { prevNative = origGetFill.call(this); } catch (_) { /* ignore */ }
          origSetFill.call(this, val);
          let nextNative;
          try { nextNative = origGetFill.call(this); } catch (_) { /* ignore */ }
          if (typeof val === 'string') {
            if (
              nextNative !== prevNative ||
              rt.colorEngine.parseColor(val) !== null ||
              val.trim().toLowerCase() === String(nextNative).toLowerCase()
            ) {
              state.fillStyle = val;
            }
          } else if (val && typeof val === 'object') {
            state.fillStyle = val;
          }
        }
      });

      Object.defineProperty(proto, 'strokeStyle', {
        configurable: true,
        enumerable: true,
        get: function () {
          return getState(this).strokeStyle;
        },
        set: function (val) {
          if (rt.bypassingContexts.has(this)) {
            origSetStroke.call(this, val);
            return;
          }
          const state = getState(this);
          let prevNative;
          try { prevNative = origGetStroke.call(this); } catch (_) { /* ignore */ }
          origSetStroke.call(this, val);
          let nextNative;
          try { nextNative = origGetStroke.call(this); } catch (_) { /* ignore */ }
          if (typeof val === 'string') {
            if (
              nextNative !== prevNative ||
              rt.colorEngine.parseColor(val) !== null ||
              val.trim().toLowerCase() === String(nextNative).toLowerCase()
            ) {
              state.strokeStyle = val;
            }
          } else if (val && typeof val === 'object') {
            state.strokeStyle = val;
          }
        }
      });

      const orig = {};
      const methodsToCapture = [
        'save', 'restore', 'scale', 'rotate', 'translate', 'transform', 'setTransform', 'resetTransform',
        'setLineDash', 'beginPath', 'closePath', 'moveTo', 'lineTo', 'rect', 'roundRect', 'arc', 'arcTo',
        'ellipse', 'bezierCurveTo', 'quadraticCurveTo', 'clip', 'clearRect', 'fillRect', 'strokeRect',
        'fillText', 'strokeText', 'fill', 'stroke', 'drawImage', 'putImageData'
      ];
      for (const name of methodsToCapture) {
        if (typeof proto[name] === 'function') {
          orig[name] = proto[name];
        }
      }

      function withTransformedStyle(ctx, isStroke, rawStyle, role, drawCall) {
        const shouldTransform =
          rt.isDarkActive() &&
          typeof rawStyle === 'string' &&
          rt.isKixCanvas(ctx.canvas);

        if (!shouldTransform) {
          return drawCall();
        }

        const transformed = rt.colorEngine.transformColor(rawStyle, role, rt.getPreset());
        if (transformed === rawStyle) {
          return drawCall();
        }

        const origSet = isStroke ? origSetStroke : origSetFill;
        rt.bypassingContexts.add(ctx);
        try {
          origSet.call(ctx, transformed);
        } finally {
          rt.bypassingContexts.delete(ctx);
        }

        try {
          return drawCall();
        } finally {
          rt.bypassingContexts.add(ctx);
          try {
            origSet.call(ctx, rawStyle);
          } finally {
            rt.bypassingContexts.delete(ctx);
          }
        }
      }

      function wrapSimpleMethod(name) {
        if (!orig[name]) return;
        const fn = orig[name];
        proto[name] = function () {
          const args = Array.prototype.slice.call(arguments);
          rt.recordOp(this, { type: 'call', name, args });
          return fn.apply(this, args);
        };
      }

      if (orig.save) {
        proto.save = function () {
          const state = getState(this);
          state.stack.push({ fillStyle: state.fillStyle, strokeStyle: state.strokeStyle });
          rt.recordOp(this, { type: 'call', name: 'save', args: [] });
          return orig.save.call(this);
        };
      }

      if (orig.restore) {
        proto.restore = function () {
          const state = getState(this);
          if (state.stack.length > 0) {
            const saved = state.stack.pop();
            state.fillStyle = saved.fillStyle;
            state.strokeStyle = saved.strokeStyle;
          }
          rt.recordOp(this, { type: 'call', name: 'restore', args: [] });
          return orig.restore.call(this);
        };
      }

      wrapSimpleMethod('scale');
      wrapSimpleMethod('rotate');
      wrapSimpleMethod('translate');
      wrapSimpleMethod('transform');
      wrapSimpleMethod('setTransform');
      wrapSimpleMethod('resetTransform');
      if (orig.setLineDash) {
        proto.setLineDash = function (segments) {
          const copy = Array.isArray(segments) ? segments.slice() : segments;
          rt.recordOp(this, { type: 'call', name: 'setLineDash', args: [copy] });
          return orig.setLineDash.call(this, segments);
        };
      }

      if (orig.beginPath) {
        proto.beginPath = function () {
          const state = getState(this);
          state.pathBox = null;
          state.curX = 0;
          state.curY = 0;
          state.subpathStartX = 0;
          state.subpathStartY = 0;
          rt.recordOp(this, { type: 'call', name: 'beginPath', args: [] });
          return orig.beginPath.call(this);
        };
      }

      if (orig.closePath) {
        proto.closePath = function () {
          const state = getState(this);
          state.curX = state.subpathStartX;
          state.curY = state.subpathStartY;
          rt.recordOp(this, { type: 'call', name: 'closePath', args: [] });
          return orig.closePath.call(this);
        };
      }

      if (orig.moveTo) {
        proto.moveTo = function (x, y) {
          const state = getState(this);
          expandBox(state, x, y);
          state.curX = x;
          state.curY = y;
          state.subpathStartX = x;
          state.subpathStartY = y;
          rt.recordOp(this, { type: 'call', name: 'moveTo', args: [x, y] });
          return orig.moveTo.call(this, x, y);
        };
      }

      if (orig.lineTo) {
        proto.lineTo = function (x, y) {
          const state = getState(this);
          expandBox(state, x, y);
          state.curX = x;
          state.curY = y;
          rt.recordOp(this, { type: 'call', name: 'lineTo', args: [x, y] });
          return orig.lineTo.call(this, x, y);
        };
      }

      if (orig.rect) {
        proto.rect = function (x, y, w, h) {
          const state = getState(this);
          expandBox(state, x, y);
          expandBox(state, x + w, y + h);
          rt.recordOp(this, { type: 'call', name: 'rect', args: [x, y, w, h] });
          return orig.rect.call(this, x, y, w, h);
        };
      }

      if (orig.roundRect) {
        proto.roundRect = function (x, y, w, h) {
          const state = getState(this);
          expandBox(state, x, y);
          expandBox(state, x + w, y + h);
          const args = Array.prototype.slice.call(arguments);
          rt.recordOp(this, { type: 'call', name: 'roundRect', args });
          return orig.roundRect.apply(this, args);
        };
      }

      if (orig.arc) {
        proto.arc = function (x, y, r) {
          const state = getState(this);
          const absR = Math.abs(r);
          expandBox(state, x - absR, y - absR);
          expandBox(state, x + absR, y + absR);
          const args = Array.prototype.slice.call(arguments);
          rt.recordOp(this, { type: 'call', name: 'arc', args });
          return orig.arc.apply(this, args);
        };
      }

      if (orig.arcTo) {
        proto.arcTo = function (x1, y1, x2, y2, r) {
          const state = getState(this);
          expandBox(state, x1, y1);
          expandBox(state, x2, y2);
          state.curX = x2;
          state.curY = y2;
          rt.recordOp(this, { type: 'call', name: 'arcTo', args: [x1, y1, x2, y2, r] });
          return orig.arcTo.call(this, x1, y1, x2, y2, r);
        };
      }

      if (orig.ellipse) {
        proto.ellipse = function (x, y, rx, ry) {
          const state = getState(this);
          const maxR = Math.max(Math.abs(rx), Math.abs(ry));
          expandBox(state, x - maxR, y - maxR);
          expandBox(state, x + maxR, y + maxR);
          const args = Array.prototype.slice.call(arguments);
          rt.recordOp(this, { type: 'call', name: 'ellipse', args });
          return orig.ellipse.apply(this, args);
        };
      }

      if (orig.bezierCurveTo) {
        proto.bezierCurveTo = function (cp1x, cp1y, cp2x, cp2y, x, y) {
          const state = getState(this);
          expandBox(state, cp1x, cp1y);
          expandBox(state, cp2x, cp2y);
          expandBox(state, x, y);
          state.curX = x;
          state.curY = y;
          rt.recordOp(this, { type: 'call', name: 'bezierCurveTo', args: [cp1x, cp1y, cp2x, cp2y, x, y] });
          return orig.bezierCurveTo.call(this, cp1x, cp1y, cp2x, cp2y, x, y);
        };
      }

      if (orig.quadraticCurveTo) {
        proto.quadraticCurveTo = function (cpx, cpy, x, y) {
          const state = getState(this);
          expandBox(state, cpx, cpy);
          expandBox(state, x, y);
          state.curX = x;
          state.curY = y;
          rt.recordOp(this, { type: 'call', name: 'quadraticCurveTo', args: [cpx, cpy, x, y] });
          return orig.quadraticCurveTo.call(this, cpx, cpy, x, y);
        };
      }

      if (orig.clip) {
        proto.clip = function () {
          const args = Array.prototype.slice.call(arguments);
          if (!rt.isReplaying() && rt.isKixCanvas(this.canvas)) {
            const safeArgs = args.map((a) => (a && typeof a === 'object' ? rt.makeWeakRef(a) : a));
            rt.recordOp(this, { type: 'clip', args: safeArgs, hasRef: args.some((a) => a && typeof a === 'object') });
          }
          return orig.clip.apply(this, args);
        };
      }

      if (orig.clearRect) {
        proto.clearRect = function (x, y, w, h) {
          if (!rt.isReplaying() && rt.isKixCanvas(this.canvas)) {
            const cov = rt.getTransformedRectCoverage(this, this.canvas, x, y, w, h);
            if (cov >= 0.8) {
              rt.clearTileLog(this.canvas);
            }
            rt.recordOp(this, { type: 'call', name: 'clearRect', args: [x, y, w, h] });
          }
          return orig.clearRect.call(this, x, y, w, h);
        };
      }

      if (orig.fillRect) {
        proto.fillRect = function (x, y, w, h) {
          const state = getState(this);
          const rawStyle = state.fillStyle;
          let role = rt.classifyFillRect(this, x, y, w, h, rawStyle);
          const isKix = rt.isKixCanvas(this.canvas);
          let cov = null;

          if (role === 'surface' && typeof rawStyle === 'string') {
            const parsed = rt.colorEngine.parseColor(rawStyle);
            const alpha = typeof this.globalAlpha === 'number' ? this.globalAlpha : 1;
            const effectiveAlpha = parsed ? parsed.a * alpha : 1;
            if (effectiveAlpha > 0.05 && effectiveAlpha <= 0.72) {
              cov = rt.getTransformedRectCoverage(this, this.canvas, x, y, w, h);
              if (cov < 0.8) {
                role = 'overlay';
              }
            }
          }

          if (!rt.isReplaying() && isKix) {
            if (rt.isOpaqueFill(this, rawStyle)) {
              if (cov === null) {
                cov = rt.getTransformedRectCoverage(this, this.canvas, x, y, w, h);
              }
              if (cov >= 0.98) {
                rt.clearTileLog(this.canvas);
              }
            }
            rt.recordOp(this, {
              type: 'draw',
              name: 'fillRect',
              isStroke: false,
              role,
              rawStyle: typeof rawStyle === 'string' ? rawStyle : rt.makeWeakRef(rawStyle),
              isStyleRef: typeof rawStyle !== 'string',
              snap: rt.snapshotStyleProps(this),
              args: [x, y, w, h]
            });
          }
          return withTransformedStyle(this, false, rawStyle, role, () =>
            orig.fillRect.call(this, x, y, w, h)
          );
        };
      }

      if (orig.strokeRect) {
        proto.strokeRect = function (x, y, w, h) {
          const state = getState(this);
          const rawStyle = state.strokeStyle;
          if (!rt.isReplaying() && rt.isKixCanvas(this.canvas)) {
            rt.recordOp(this, {
              type: 'draw',
              name: 'strokeRect',
              isStroke: true,
              role: 'stroke',
              rawStyle: typeof rawStyle === 'string' ? rawStyle : rt.makeWeakRef(rawStyle),
              isStyleRef: typeof rawStyle !== 'string',
              snap: rt.snapshotStyleProps(this),
              args: [x, y, w, h]
            });
          }
          return withTransformedStyle(this, true, rawStyle, 'stroke', () =>
            orig.strokeRect.call(this, x, y, w, h)
          );
        };
      }

      if (orig.fillText) {
        proto.fillText = function () {
          const state = getState(this);
          const rawStyle = state.fillStyle;
          const args = Array.prototype.slice.call(arguments);
          if (!rt.isReplaying() && rt.isKixCanvas(this.canvas)) {
            rt.recordOp(this, {
              type: 'draw',
              name: 'fillText',
              isStroke: false,
              role: 'text',
              rawStyle: typeof rawStyle === 'string' ? rawStyle : rt.makeWeakRef(rawStyle),
              isStyleRef: typeof rawStyle !== 'string',
              snap: rt.snapshotStyleProps(this),
              args
            });
          }
          return withTransformedStyle(this, false, rawStyle, 'text', () =>
            orig.fillText.apply(this, args)
          );
        };
      }

      if (orig.strokeText) {
        proto.strokeText = function () {
          const state = getState(this);
          const rawStyle = state.strokeStyle;
          const args = Array.prototype.slice.call(arguments);
          if (!rt.isReplaying() && rt.isKixCanvas(this.canvas)) {
            rt.recordOp(this, {
              type: 'draw',
              name: 'strokeText',
              isStroke: true,
              role: 'stroke',
              rawStyle: typeof rawStyle === 'string' ? rawStyle : rt.makeWeakRef(rawStyle),
              isStyleRef: typeof rawStyle !== 'string',
              snap: rt.snapshotStyleProps(this),
              args
            });
          }
          return withTransformedStyle(this, true, rawStyle, 'stroke', () =>
            orig.strokeText.apply(this, args)
          );
        };
      }

      if (orig.fill) {
        proto.fill = function () {
          const state = getState(this);
          const rawStyle = state.fillStyle;
          const args = Array.prototype.slice.call(arguments);
          const pathArg = args.length > 0 && args[0] && typeof args[0] === 'object' ? args[0] : null;
          const role = rt.classifyFillPath(this, state, rawStyle, pathArg);
          if (!rt.isReplaying() && rt.isKixCanvas(this.canvas)) {
            const safeArgs = args.map((a) => (a && typeof a === 'object' ? rt.makeWeakRef(a) : a));
            rt.recordOp(this, {
              type: 'draw',
              name: 'fill',
              isStroke: false,
              role,
              rawStyle: typeof rawStyle === 'string' ? rawStyle : rt.makeWeakRef(rawStyle),
              isStyleRef: typeof rawStyle !== 'string',
              snap: rt.snapshotStyleProps(this),
              hasArgRef: args.some((a) => a && typeof a === 'object'),
              args: safeArgs
            });
          }
          return withTransformedStyle(this, false, rawStyle, role, () =>
            orig.fill.apply(this, args)
          );
        };
      }

      if (orig.stroke) {
        proto.stroke = function () {
          const state = getState(this);
          const rawStyle = state.strokeStyle;
          const args = Array.prototype.slice.call(arguments);
          let role = 'stroke';
          if (typeof rawStyle === 'string') {
            const { cssSx, cssSy } = rt.getCssScale(this);
            const lw = typeof this.lineWidth === 'number' ? this.lineWidth : 1;
            if (lw * Math.max(cssSx, cssSy) >= 8) {
              const parsed = rt.colorEngine.parseColor(rawStyle);
              if (parsed && rt.colorEngine.relativeLuminance(parsed) > 0.45) {
                role = 'surface';
              }
            }
          }
          if (!rt.isReplaying() && rt.isKixCanvas(this.canvas)) {
            const safeArgs = args.map((a) => (a && typeof a === 'object' ? rt.makeWeakRef(a) : a));
            rt.recordOp(this, {
              type: 'draw',
              name: 'stroke',
              isStroke: true,
              role,
              rawStyle: typeof rawStyle === 'string' ? rawStyle : rt.makeWeakRef(rawStyle),
              isStyleRef: typeof rawStyle !== 'string',
              snap: rt.snapshotStyleProps(this),
              hasArgRef: args.some((a) => a && typeof a === 'object'),
              args: safeArgs
            });
          }
          return withTransformedStyle(this, true, rawStyle, role, () =>
            orig.stroke.apply(this, args)
          );
        };
      }

      if (orig.drawImage) {
        proto.drawImage = function (source) {
          const args = Array.prototype.slice.call(arguments);
          if (!rt.isReplaying() && rt.isKixCanvas(this.canvas)) {
            const tile = rt.getOrCreateTileLog(this.canvas);
            if (rt.isVolatileSource(source)) {
              tile.hasVolatileSource = true;
            }
            const rest = args.slice(1);
            rt.recordOp(this, {
              type: 'drawImage',
              sourceRef: rt.makeWeakRef(source),
              snap: rt.snapshotStyleProps(this),
              rest
            });
          }
          return orig.drawImage.apply(this, args);
        };
      }

      if (orig.putImageData) {
        proto.putImageData = function () {
          if (!rt.isReplaying() && rt.isKixCanvas(this.canvas)) {
            const tile = rt.getOrCreateTileLog(this.canvas);
            tile.hasVolatileSource = true;
          }
          return orig.putImageData.apply(this, arguments);
        };
      }

      const hookRecord = {
        orig,
        origSetFill,
        origSetStroke,
        getState,
        setRuntime: (nextRt) => { rt = nextRt; }
      };
      patchedPrototypes.set(proto, hookRecord);
      return hookRecord;
    }

    function patchHTMLCanvasSizing(canvasProto) {
      if (!canvasProto) return;
      if (patchedCanvasPrototypes.has(canvasProto)) {
        patchedCanvasPrototypes.get(canvasProto).setClearFn(clearTileLog);
        return;
      }

      let clearFn = clearTileLog;
      patchedCanvasPrototypes.set(canvasProto, {
        setClearFn: (fn) => { clearFn = fn; }
      });

      for (const prop of ['width', 'height']) {
        const desc = Object.getOwnPropertyDescriptor(canvasProto, prop);
        if (desc && typeof desc.set === 'function') {
          const origSet = desc.set;
          const origGet = desc.get;
          Object.defineProperty(canvasProto, prop, {
            configurable: true,
            enumerable: desc.enumerable,
            get: origGet,
            set: function (val) {
              clearFn(this);
              return origSet.call(this, val);
            }
          });
        }
      }
    }

    function patchPath2DPrototype(pathProto) {
      if (!pathProto || patchedPath2DPrototypes.has(pathProto)) return;
      patchedPath2DPrototypes.add(pathProto);

      const pathBoxStates = new WeakMap();
      function updatePathBox(p, fn) {
        let s = pathBoxStates.get(p);
        if (!s) {
          s = { pathBox: null };
          pathBoxStates.set(p, s);
        }
        fn(s);
        if (s.pathBox) {
          path2DBoxes.set(p, s.pathBox);
        }
      }

      const specs = {
        moveTo: (s, a) => expandBox(s, a[0], a[1]),
        lineTo: (s, a) => expandBox(s, a[0], a[1]),
        rect: (s, a) => { expandBox(s, a[0], a[1]); expandBox(s, a[0] + a[2], a[1] + a[3]); },
        roundRect: (s, a) => { expandBox(s, a[0], a[1]); expandBox(s, a[0] + a[2], a[1] + a[3]); },
        arc: (s, a) => { const r = Math.abs(a[2]); expandBox(s, a[0] - r, a[1] - r); expandBox(s, a[0] + r, a[1] + r); },
        arcTo: (s, a) => { expandBox(s, a[0], a[1]); expandBox(s, a[2], a[3]); },
        ellipse: (s, a) => { const r = Math.max(Math.abs(a[2]), Math.abs(a[3])); expandBox(s, a[0] - r, a[1] - r); expandBox(s, a[0] + r, a[1] + r); },
        bezierCurveTo: (s, a) => { expandBox(s, a[0], a[1]); expandBox(s, a[2], a[3]); expandBox(s, a[4], a[5]); },
        quadraticCurveTo: (s, a) => { expandBox(s, a[0], a[1]); expandBox(s, a[2], a[3]); }
      };

      for (const name of Object.keys(specs)) {
        if (typeof pathProto[name] === 'function') {
          const origFn = pathProto[name];
          const updater = specs[name];
          pathProto[name] = function () {
            const args = arguments;
            updatePathBox(this, (s) => updater(s, args));
            return origFn.apply(this, args);
          };
        }
      }
    }

    if (CanvasCtx2D) {
      patchContextPrototype(CanvasCtx2D.prototype);
    }
    if (OffscreenCtx2D) {
      patchContextPrototype(OffscreenCtx2D.prototype);
    }
    if (HTMLCanvasCtor) {
      patchHTMLCanvasSizing(HTMLCanvasCtor.prototype);
    }
    if (Path2DCtor) {
      patchPath2DPrototype(Path2DCtor.prototype);
    }

    const shadowRoots = new Set();
    const trackedShadowRoots = new WeakSet();
    const adoptedShadowRoots = new WeakSet();
    let sharedShadowSheet = null;
    let shadowSheetText = '';

    if (CSSStyleSheetCtor) {
      try {
        sharedShadowSheet = new CSSStyleSheetCtor();
      } catch (_) {
        sharedShadowSheet = null;
      }
    }

    function buildShadowCss(presetName) {
      const presets = colorEngine.PRESETS || {};
      const p = presets[presetName] || presets.charcoal;
      if (!p) return '';
      return [
        ':host {',
        '  color-scheme: dark;',
        '  --gm3-sys-color-surface: ' + p.workspace + ';',
        '  --gm3-sys-color-surface-container: ' + p.elevated + ';',
        '  --gm3-sys-color-surface-container-low: ' + p.workspace + ';',
        '  --gm3-sys-color-surface-container-high: ' + p.popup + ';',
        '  --gm3-sys-color-surface-container-highest: ' + p.hover + ';',
        '  --gm3-sys-color-on-surface: ' + p.primaryText + ';',
        '  --gm3-sys-color-on-surface-variant: ' + p.secondaryText + ';',
        '  --gm3-sys-color-outline: ' + p.border + ';',
        '  --gm3-sys-color-outline-variant: ' + p.border + ';',
        '  --gm3-sys-color-primary: ' + p.accent + ';',
        '  --gm3-sys-color-on-primary: #0d1b2a;',
        '  --gm3-sys-color-secondary-container: #283b56;',
        '  --gm3-sys-color-on-secondary-container: #c2e7ff;',
        '  --md-sys-color-surface: ' + p.workspace + ';',
        '  --md-sys-color-on-surface: ' + p.primaryText + ';',
        '  --md-sys-color-on-surface-variant: ' + p.secondaryText + ';',
        '  --md-sys-color-secondary-container: #283b56;',
        '  --md-sys-color-on-secondary-container: #c2e7ff;',
        '  background-color: ' + p.workspace + ';',
        '  color: ' + p.primaryText + ';',
        '}',
        ':host > div:not([aria-selected="true"]):not(.selected):not(.active):not(.tab-pill), :host > section, .tabs-root, [class*="root"]:not([aria-selected="true"]):not(.selected):not(.active), [class*="panel"]:not([aria-selected="true"]):not(.selected):not(.active), .header, .tabs-header, .tab-list, .navigation-tabs, .document-tabs, [role="tablist"], [role="tree"], header, nav, .container, .surface, .wrapper {',
        '  background-color: ' + p.workspace + ' !important;',
        '  color: ' + p.primaryText + ' !important;',
        '  border-color: ' + p.border + ' !important;',
        '}',
        'button, [role="tab"], [role="button"], [role="treeitem"], .tab-item, .tab-pill {',
        '  background-color: transparent;',
        '  color: ' + p.primaryText + ' !important;',
        '}',
        'button:hover, [role="tab"]:hover, [role="button"]:hover, [role="treeitem"]:hover, .tab-item:hover, .tab-pill:hover {',
        '  background-color: ' + p.hover + ' !important;',
        '}',
        ':host > [aria-selected="true"], :host > .selected, :host > .active, [aria-selected="true"], [aria-current="true"], .selected, .active, [data-active="true"], .tab-item.selected, .tab-pill.active {',
        '  background-color: #283b56 !important;',
        '  color: #c2e7ff !important;',
        '}',
        '[aria-selected="true"] .tab-label, [aria-selected="true"] span, [aria-current="true"] span, .selected span, .active span {',
        '  color: #c2e7ff !important;',
        '}',
        'button svg, [role="button"] svg, [role="tab"] svg, .tab-icon svg, .icon svg {',
        '  color: ' + p.primaryText + ';',
        '  fill: currentColor;',
        '}',
        '.docs-icon-img, img.icon {',
        '  filter: invert(0.88) hue-rotate(180deg) brightness(1.05);',
        '}',
        '.hint, .empty-state, .outline-hint, .subtitle, .secondary, p, [class*="hint"], [class*="empty"] {',
        '  color: ' + p.secondaryText + ' !important;',
        '}'
      ].join('\n');
    }

    function pruneShadowRoots() {
      for (const ref of shadowRoots) {
        const sr = ref.deref();
        if (!sr || !sr.host) {
          shadowRoots.delete(ref);
        }
      }
      while (shadowRoots.size > MAX_SHADOW_ROOTS) {
        const oldest = shadowRoots.values().next().value;
        shadowRoots.delete(oldest);
      }
    }

    function isTargetShadowHost(host) {
      if (!host) return false;
      try {
        if (typeof host.closest === 'function' && host.closest(SHADOW_HOST_SELECTOR)) {
          return true;
        }
        const body = doc && doc.body;
        if (
          !host.isConnected &&
          body &&
          body.classList &&
          typeof body.classList.contains === 'function' &&
          (body.classList.contains('docs-gm') || body.classList.contains('docs-material'))
        ) {
          return true;
        }
      } catch (_) {
        return false;
      }
      return false;
    }

    function adoptSheetOnShadowRoot(sr) {
      if (!sr) return;
      if (!trackedShadowRoots.has(sr)) {
        trackedShadowRoots.add(sr);
        shadowRoots.add(makeWeakRef(sr));
        if (shadowRoots.size > MAX_SHADOW_ROOTS) {
          pruneShadowRoots();
        }
      }
      if (!sharedShadowSheet || adoptedShadowRoots.has(sr)) return;
      try {
        const sheets = sr.adoptedStyleSheets;
        if (sheets && typeof sheets.length === 'number') {
          adoptedShadowRoots.add(sr);
          sr.adoptedStyleSheets = Array.prototype.slice.call(sheets).concat(sharedShadowSheet);
        }
      } catch (_) {
        // ignore
      }
    }

    function scanExistingShadowRoots() {
      if (!doc || typeof doc.querySelectorAll !== 'function') return;
      try {
        const containers = doc.querySelectorAll('.navigation-widget, .left-sidebar-container');
        for (let i = 0; i < containers.length; i++) {
          const container = containers[i];
          if (container && container.shadowRoot) {
            adoptSheetOnShadowRoot(container.shadowRoot);
          }
          if (container && typeof container.querySelectorAll === 'function') {
            const descendants = container.querySelectorAll('*');
            for (let j = 0; j < descendants.length; j++) {
              if (descendants[j] && descendants[j].shadowRoot) {
                adoptSheetOnShadowRoot(descendants[j].shadowRoot);
              }
            }
          }
        }
      } catch (_) {
        // ignore
      }
    }

    function updateShadowStyles() {
      const nextText = isDarkActive() ? buildShadowCss(currentPreset) : '';
      if (nextText !== shadowSheetText) {
        shadowSheetText = nextText;
        if (sharedShadowSheet && typeof sharedShadowSheet.replaceSync === 'function') {
          try {
            sharedShadowSheet.replaceSync(nextText);
          } catch (_) {
            // ignore
          }
        }
      }
    }

    function patchAttachShadow(elemProto) {
      if (!elemProto || typeof elemProto.attachShadow !== 'function') return;
      const handler = (host, sr) => {
        if (sr && isTargetShadowHost(host)) {
          adoptSheetOnShadowRoot(sr);
        }
      };
      if (patchedElementPrototypes.has(elemProto)) {
        patchedElementPrototypes.get(elemProto).setHandler(handler);
        return;
      }
      let currentHandler = handler;
      patchedElementPrototypes.set(elemProto, {
        setHandler: (fn) => {
          currentHandler = fn;
        }
      });
      const origAttachShadow = elemProto.attachShadow;
      elemProto.attachShadow = function () {
        const sr = origAttachShadow.apply(this, arguments);
        try {
          currentHandler(this, sr);
        } catch (_) {
          // ignore
        }
        return sr;
      };
    }

    if (ElementCtor) {
      patchAttachShadow(ElementCtor.prototype);
    }

    function isDetachedPermittedTile(canvas, tile) {
      if (canvas.isConnected) return true;
      if (tile && tile.wasConnected) return false;
      return Boolean(
        canvas.classList &&
          typeof canvas.classList.contains === 'function' &&
          canvas.classList.contains('kix-canvas-tile-content')
      );
    }

    function replayTile(canvas) {
      const tile = tileLogs.get(canvas);
      if (!tile || tile.overflow || tile.hasVolatileSource || !isDetachedPermittedTile(canvas, tile)) {
        return false;
      }
      if (!canvas.width || !canvas.height || tile.ops.length === 0) {
        return true;
      }

      let ctx = null;
      try {
        ctx = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
      } catch (_) {
        return false;
      }
      if (!ctx) return false;

      const ctxProto = Object.getPrototypeOf(ctx);
      const hooks = ctxProto ? patchedPrototypes.get(ctxProto) : null;
      if (!hooks) return false;

      const { orig, origSetFill, origSetStroke, getState } = hooks;
      const state = getState(ctx);
      const savedFill = state.fillStyle;
      const savedStroke = state.strokeStyle;

      isReplaying = true;
      let extraDepth = 0;
      let didSave = false;
      try {
        if (orig.save) {
          orig.save.call(ctx);
          didSave = true;
        }
        if (orig.resetTransform) {
          orig.resetTransform.call(ctx);
        } else if (orig.setTransform) {
          orig.setTransform.call(ctx, 1, 0, 0, 1, 0, 0);
        }
        if (orig.clearRect) {
          orig.clearRect.call(ctx, 0, 0, canvas.width, canvas.height);
        }

        const ops = tile.ops;
        const dark = isDarkActive();
        for (let i = 0; i < ops.length; i++) {
          const op = ops[i];
          if (op.type === 'call') {
            const fn = orig[op.name];
            if (fn) fn.apply(ctx, op.args);
            if (op.name === 'save') extraDepth++;
            else if (op.name === 'restore' && extraDepth > 0) extraDepth--;
          } else if (op.type === 'clip') {
            let args = op.args;
            if (op.hasRef) {
              args = new Array(op.args.length);
              for (let j = 0; j < op.args.length; j++) {
                const item = op.args[j];
                if (item && typeof item.deref === 'function') {
                  const derefed = item.deref();
                  if (!derefed) return false;
                  args[j] = derefed;
                } else {
                  args[j] = item;
                }
              }
            }
            if (orig.clip) orig.clip.apply(ctx, args);
          } else if (op.type === 'drawImage') {
            const src = op.sourceRef.deref();
            if (!src) return false;
            applyStyleProps(ctx, op.snap);
            if (orig.drawImage) {
              orig.drawImage.apply(ctx, [src].concat(op.rest));
            }
          } else if (op.type === 'draw') {
            applyStyleProps(ctx, op.snap);

            let rawStyle = op.rawStyle;
            if (op.isStyleRef) {
              rawStyle = rawStyle && typeof rawStyle.deref === 'function' ? rawStyle.deref() : null;
              if (!rawStyle) return false;
            }

            let args = op.args;
            if (op.hasArgRef) {
              args = new Array(op.args.length);
              for (let j = 0; j < op.args.length; j++) {
                const item = op.args[j];
                if (item && typeof item.deref === 'function') {
                  const derefed = item.deref();
                  if (!derefed) return false;
                  args[j] = derefed;
                } else {
                  args[j] = item;
                }
              }
            }

            const appliedStyle =
              dark && typeof rawStyle === 'string'
                ? colorEngine.transformColor(rawStyle, op.role, currentPreset)
                : rawStyle;

            const origSet = op.isStroke ? origSetStroke : origSetFill;
            bypassingContexts.add(ctx);
            try {
              origSet.call(ctx, appliedStyle);
            } finally {
              bypassingContexts.delete(ctx);
            }

            const fn = orig[op.name];
            if (fn) fn.apply(ctx, args);
          }
        }
        return true;
      } catch (_) {
        return false;
      } finally {
        try {
          while (extraDepth > 0 && orig.restore) {
            orig.restore.call(ctx);
            extraDepth--;
          }
          if (didSave && orig.restore) {
            orig.restore.call(ctx);
          }
        } catch (_) {
          // ignore
        }
        state.fillStyle = savedFill;
        state.strokeStyle = savedStroke;
        bypassingContexts.add(ctx);
        try {
          origSetFill.call(ctx, savedFill);
          origSetStroke.call(ctx, savedStroke);
        } catch (_) {
          // ignore
        } finally {
          bypassingContexts.delete(ctx);
        }
        isReplaying = false;
      }
    }

    function triggerFallbackNudge() {
      try {
        if (win && typeof win.dispatchEvent === 'function') {
          const Evt = win.Event || (typeof Event !== 'undefined' ? Event : null);
          if (Evt) {
            win.dispatchEvent(new Evt('resize'));
          }
        }
        const editor = doc && typeof doc.querySelector === 'function'
          ? doc.querySelector('.kix-appview-editor')
          : null;
        if (editor && editor.style) {
          const prevPadding = editor.style.paddingRight;
          editor.style.paddingRight = '1px';
          const restore = () => {
            editor.style.paddingRight = prevPadding;
          };
          if (raf) raf(restore);
          else restore();
        }
      } catch (_) {
        // ignore
      }
    }

    function replayAllActiveTiles() {
      pruneActiveTiles();
      let needsFallback = false;
      for (const ref of activeTiles) {
        const canvas = ref.deref();
        if (!canvas) {
          activeTiles.delete(ref);
          continue;
        }
        const tile = tileLogs.get(canvas);
        if (!isDetachedPermittedTile(canvas, tile)) {
          activeTiles.delete(ref);
          continue;
        }
        if (!replayTile(canvas)) {
          needsFallback = true;
        }
      }
      if (needsFallback) {
        triggerFallbackNudge();
      }
    }

    function scheduleReplay() {
      if (!raf) {
        replayAllActiveTiles();
        return;
      }
      if (pendingRafId !== null) return;
      pendingRafId = raf(() => {
        pendingRafId = null;
        replayAllActiveTiles();
      });
    }

    syncStateFromDom();
    updateShadowStyles();
    scanExistingShadowRoots();

    function handleDomReady() {
      scanExistingShadowRoots();
    }
    if (doc && typeof doc.addEventListener === 'function' && doc.readyState === 'loading') {
      doc.addEventListener('DOMContentLoaded', handleDomReady, { once: true });
    }

    let observer = null;
    if (MutationObserverCtor && doc && doc.documentElement) {
      observer = new MutationObserverCtor(() => {
        const prevEnabled = currentEnabled;
        const prevPreset = currentPreset;
        syncStateFromDom();
        if (currentEnabled !== prevEnabled || currentPreset !== prevPreset) {
          updateShadowStyles();
          scanExistingShadowRoots();
          scheduleReplay();
        }
      });
      observer.observe(doc.documentElement, {
        attributes: true,
        attributeFilter: ['data-gddm-enabled', 'data-gddm-preset']
      });
    }

    function handleBeforePrint() {
      if (!isPrinting) {
        isPrinting = true;
        updateShadowStyles();
        replayAllActiveTiles();
      }
    }

    function handleAfterPrint() {
      if (isPrinting) {
        isPrinting = false;
        updateShadowStyles();
        replayAllActiveTiles();
      }
    }

    function handlePrintMediaChange(e) {
      const next = Boolean(e && e.matches);
      if (next !== isPrinting) {
        isPrinting = next;
        updateShadowStyles();
        replayAllActiveTiles();
      }
    }

    let printMql = null;
    if (win && typeof win.addEventListener === 'function') {
      win.addEventListener('beforeprint', handleBeforePrint);
      win.addEventListener('afterprint', handleAfterPrint);
    }
    if (win && typeof win.matchMedia === 'function') {
      try {
        printMql = win.matchMedia('print');
        if (printMql && typeof printMql.addEventListener === 'function') {
          printMql.addEventListener('change', handlePrintMediaChange);
        } else if (printMql && typeof printMql.addListener === 'function') {
          printMql.addListener(handlePrintMediaChange);
        }
      } catch (_) {
        // ignore
      }
    }

    function destroy() {
      if (CanvasCtx2D) {
        activeInstances.delete(CanvasCtx2D.prototype);
      }
      if (observer) {
        observer.disconnect();
        observer = null;
      }
      if (doc && typeof doc.removeEventListener === 'function') {
        doc.removeEventListener('DOMContentLoaded', handleDomReady);
      }
      if (win && typeof win.removeEventListener === 'function') {
        win.removeEventListener('beforeprint', handleBeforePrint);
        win.removeEventListener('afterprint', handleAfterPrint);
      }
      if (printMql) {
        if (typeof printMql.removeEventListener === 'function') {
          printMql.removeEventListener('change', handlePrintMediaChange);
        } else if (typeof printMql.removeListener === 'function') {
          printMql.removeListener(handlePrintMediaChange);
        }
      }
      shadowSheetText = '';
      if (sharedShadowSheet && typeof sharedShadowSheet.replaceSync === 'function') {
        try {
          sharedShadowSheet.replaceSync('');
        } catch (_) {
          // ignore
        }
      }
    }

    const instance = {
      isDarkActive,
      isKixCanvas,
      replayAllActiveTiles,
      getStateForTest: () => ({
        enabled: currentEnabled,
        preset: currentPreset,
        isPrinting,
        activeTileCount: activeTiles.size,
        shadowRootCount: shadowRoots.size
      }),
      getTileLogForTest: (canvas) => tileLogs.get(canvas),
      getShadowSheetTextForTest: () => shadowSheetText,
      getShadowSheetForTest: () => sharedShadowSheet,
      destroy
    };

    if (CanvasCtx2D) {
      activeInstances.set(CanvasCtx2D.prototype, instance);
    }

    return instance;
  }

  const handedOffEngine = globalThis[COLOR_ENGINE_SYMBOL];
  if (COLOR_ENGINE_SYMBOL in globalThis) {
    delete globalThis[COLOR_ENGINE_SYMBOL];
  }

  if (typeof module === 'object' && module && typeof module.exports === 'object') {
    module.exports = { installCanvasEngine };
  } else if (handedOffEngine) {
    installCanvasEngine({
      window: typeof window !== 'undefined' ? window : globalThis,
      document: typeof document !== 'undefined' ? document : null,
      colorEngine: handedOffEngine
    });
  }
})();
