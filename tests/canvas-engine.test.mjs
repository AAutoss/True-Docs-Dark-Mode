import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const colorEngineSrc = fs.readFileSync(path.join(rootDir, 'extension/content/color-engine.js'), 'utf8');
const canvasEngineSrc = fs.readFileSync(path.join(rootDir, 'extension/content/canvas-engine.js'), 'utf8');

const COLOR_ENGINE_SYM = Symbol.for('gddm.colorEngine.v1');

/**
 * Creates a faithful browser-like MAIN-world mock environment with:
 * - documentElement dataset/attribute synchronization + MutationObserver
 * - HTMLCanvasElement + CanvasRenderingContext2D prototypes recording raw vs native draw ops
 * - Zero `module`/`exports` globals (true MV3 classic script environment)
 */
function createMockBrowserEnv({ initialEnabled = '1', initialPreset = 'charcoal', devicePixelRatio = 1 } = {}) {
  const nativeCalls = [];
  let createdCanvasCount = 0;
  const canvasRegistry = [];
  const observers = new Set();
  const windowListeners = new Map();
  const mqlListeners = new Set();
  let printMediaMatches = false;
  let rafId = 0;
  const rafQueue = new Map();

  class CanvasGradient {}
  class CanvasPattern {}

  class MockPath2D {
    constructor(arg) {
      this._init = arg;
    }
    moveTo() {}
    lineTo() {}
    rect() {}
    roundRect() {}
    arc() {}
    arcTo() {}
    ellipse() {}
    bezierCurveTo() {}
    quadraticCurveTo() {}
    clip() {
      nativeCalls.push({ op: 'clip', canvas: this.canvas });
    }
    reset() {
      const st = getCtxState(this);
      st.fillStyle = '#000000';
      st.strokeStyle = '#000000';
      rawFillStyleSlot.set(this, '#000000');
      rawStrokeStyleSlot.set(this, '#000000');
      st.stack.length = 0;
      st.a = 1; st.b = 0; st.c = 0; st.d = 1; st.e = 0; st.f = 0;
      this.globalAlpha = 1;
      this.globalCompositeOperation = 'source-over';
      this.shadowBlur = 0;
      this.shadowColor = 'rgba(0, 0, 0, 0)';
      this.letterSpacing = '0px';
      this._lineDash = [];
    }
  }

  class MockDOMMatrix {
    constructor(a = 1, b = 0, c = 0, d = 1, e = 0, f = 0) {
      this.a = a;
      this.b = b;
      this.c = c;
      this.d = d;
      this.e = e;
      this.f = f;
    }
  }

  const rawFillStyleSlot = new WeakMap();
  const rawStrokeStyleSlot = new WeakMap();
  const ctxInternalState = new WeakMap();

  function getCtxState(ctx) {
    let st = ctxInternalState.get(ctx);
    if (!st) {
      st = {
        fillStyle: '#000000',
        strokeStyle: '#000000',
        a: 1,
        b: 0,
        c: 0,
        d: 1,
        e: 0,
        f: 0,
        stack: [],
      };
      ctxInternalState.set(ctx, st);
    }
    return st;
  }

  class MockCanvasRenderingContext2D {
    constructor(canvas) {
      this.canvas = canvas;
      this.globalAlpha = 1;
      this.globalCompositeOperation = 'source-over';
      this.lineWidth = 1;
      this.shadowColor = 'rgba(0, 0, 0, 0)';
      this.shadowBlur = 0;
      this.shadowOffsetX = 0;
      this.shadowOffsetY = 0;
      this.filter = 'none';
      this.imageSmoothingEnabled = true;
      this.letterSpacing = '0px';
      this.wordSpacing = '0px';
      this._lineDash = [];
      rawFillStyleSlot.set(this, '#000000');
      rawStrokeStyleSlot.set(this, '#000000');
      getCtxState(this);
    }

    getLineDash() {
      return this._lineDash.slice();
    }

    setLineDash(segments) {
      this._lineDash = Array.isArray(segments) ? segments.slice() : [];
    }

    get fillStyle() {
      return rawFillStyleSlot.get(this);
    }
    set fillStyle(v) {
      rawFillStyleSlot.set(this, v);
      getCtxState(this).fillStyle = v;
    }

    get strokeStyle() {
      return rawStrokeStyleSlot.get(this);
    }
    set strokeStyle(v) {
      rawStrokeStyleSlot.set(this, v);
      getCtxState(this).strokeStyle = v;
    }

    save() {
      if (!(this instanceof MockCanvasRenderingContext2D)) {
        throw new TypeError('Illegal invocation');
      }
      const st = getCtxState(this);
      st.stack.push({
        fillStyle: st.fillStyle,
        strokeStyle: st.strokeStyle,
        globalAlpha: this.globalAlpha,
        globalCompositeOperation: this.globalCompositeOperation,
        shadowColor: this.shadowColor,
        shadowBlur: this.shadowBlur,
        shadowOffsetX: this.shadowOffsetX,
        shadowOffsetY: this.shadowOffsetY,
        filter: this.filter,
        imageSmoothingEnabled: this.imageSmoothingEnabled,
        letterSpacing: this.letterSpacing,
        wordSpacing: this.wordSpacing,
        lineDash: this._lineDash.slice(),
        a: st.a,
        b: st.b,
        c: st.c,
        d: st.d,
        e: st.e,
        f: st.f,
      });
    }

    restore() {
      if (!(this instanceof MockCanvasRenderingContext2D)) {
        throw new TypeError('Illegal invocation');
      }
      const st = getCtxState(this);
      const prev = st.stack.pop();
      if (prev) {
        st.fillStyle = prev.fillStyle;
        st.strokeStyle = prev.strokeStyle;
        this.globalAlpha = prev.globalAlpha;
        this.globalCompositeOperation = prev.globalCompositeOperation;
        this.shadowColor = prev.shadowColor;
        this.shadowBlur = prev.shadowBlur;
        this.shadowOffsetX = prev.shadowOffsetX;
        this.shadowOffsetY = prev.shadowOffsetY;
        this.filter = prev.filter;
        this.imageSmoothingEnabled = prev.imageSmoothingEnabled;
        this.letterSpacing = prev.letterSpacing;
        this.wordSpacing = prev.wordSpacing;
        this._lineDash = prev.lineDash.slice();
        rawFillStyleSlot.set(this, prev.fillStyle);
        rawStrokeStyleSlot.set(this, prev.strokeStyle);
        st.a = prev.a;
        st.b = prev.b;
        st.c = prev.c;
        st.d = prev.d;
        st.e = prev.e;
        st.f = prev.f;
      }
    }

    scale(sx, sy) {
      const st = getCtxState(this);
      st.a *= sx;
      st.d *= sy;
    }

    translate(tx, ty) {
      const st = getCtxState(this);
      st.e += tx * st.a;
      st.f += ty * st.d;
    }

    setTransform(a, b, c, d, e, f) {
      const st = getCtxState(this);
      if (typeof a === 'object' && a !== null) {
        st.a = a.a ?? 1;
        st.b = a.b ?? 0;
        st.c = a.c ?? 0;
        st.d = a.d ?? 1;
        st.e = a.e ?? 0;
        st.f = a.f ?? 0;
      } else {
        st.a = a;
        st.b = b;
        st.c = c;
        st.d = d;
        st.e = e;
        st.f = f;
      }
    }

    resetTransform() {
      this.setTransform(1, 0, 0, 1, 0, 0);
    }

    getTransform() {
      const st = getCtxState(this);
      return new MockDOMMatrix(st.a, st.b, st.c, st.d, st.e, st.f);
    }

    beginPath() {}
    closePath() {}
    moveTo() {}
    lineTo() {}
    rect() {}
    roundRect() {}
    arc() {}
    ellipse() {}
    bezierCurveTo() {}
    quadraticCurveTo() {}
    clip() {
      nativeCalls.push({ op: 'clip', canvas: this.canvas });
    }
    reset() {
      const st = getCtxState(this);
      st.fillStyle = '#000000';
      st.strokeStyle = '#000000';
      rawFillStyleSlot.set(this, '#000000');
      rawStrokeStyleSlot.set(this, '#000000');
      st.stack.length = 0;
      st.a = 1; st.b = 0; st.c = 0; st.d = 1; st.e = 0; st.f = 0;
      this.globalAlpha = 1;
      this.globalCompositeOperation = 'source-over';
      this.shadowBlur = 0;
      this.shadowColor = 'rgba(0, 0, 0, 0)';
      this.letterSpacing = '0px';
      this._lineDash = [];
    }

    fillText(text, x, y) {
      const st = getCtxState(this);
      nativeCalls.push({
        op: 'fillText',
        canvas: this.canvas,
        text,
        x,
        y,
        fillStyle: rawFillStyleSlot.get(this),
        matrix: [st.a, st.b, st.c, st.d, st.e, st.f],
        shadowBlur: this.shadowBlur,
        shadowColor: this.shadowColor,
        letterSpacing: this.letterSpacing,
      });
    }

    strokeText(text, x, y) {
      nativeCalls.push({
        op: 'strokeText',
        canvas: this.canvas,
        text,
        x,
        y,
        strokeStyle: rawStrokeStyleSlot.get(this),
      });
    }

    fillRect(x, y, w, h) {
      nativeCalls.push({
        op: 'fillRect',
        canvas: this.canvas,
        x,
        y,
        w,
        h,
        fillStyle: rawFillStyleSlot.get(this),
      });
    }

    strokeRect(x, y, w, h) {
      nativeCalls.push({
        op: 'strokeRect',
        canvas: this.canvas,
        x,
        y,
        w,
        h,
        strokeStyle: rawStrokeStyleSlot.get(this),
      });
    }

    clearRect(x, y, w, h) {
      nativeCalls.push({
        op: 'clearRect',
        canvas: this.canvas,
        x,
        y,
        w,
        h,
      });
    }

    fill(pathArg) {
      nativeCalls.push({
        op: 'fill',
        canvas: this.canvas,
        pathArg,
        fillStyle: rawFillStyleSlot.get(this),
      });
    }

    stroke(pathArg) {
      nativeCalls.push({
        op: 'stroke',
        canvas: this.canvas,
        pathArg,
        lineWidth: this.lineWidth,
        strokeStyle: rawStrokeStyleSlot.get(this),
        shadowBlur: this.shadowBlur,
        lineDash: this._lineDash.slice(),
      });
    }

    drawImage(...args) {
      nativeCalls.push({
        op: 'drawImage',
        canvas: this.canvas,
        args,
        filter: this.filter,
        fillStyle: rawFillStyleSlot.get(this),
        strokeStyle: rawStrokeStyleSlot.get(this),
      });
    }

    putImageData(...args) {
      nativeCalls.push({
        op: 'putImageData',
        canvas: this.canvas,
        args,
      });
    }
  }

  class MockOffscreenCanvasRenderingContext2D {
    constructor(canvas) {
      this.canvas = canvas;
      this.globalAlpha = 1;
      this.globalCompositeOperation = 'source-over';
      this.lineWidth = 1;
      this.shadowColor = 'rgba(0, 0, 0, 0)';
      this.shadowBlur = 0;
      this.shadowOffsetX = 0;
      this.shadowOffsetY = 0;
      this.filter = 'none';
      this.imageSmoothingEnabled = true;
      this.letterSpacing = '0px';
      this.wordSpacing = '0px';
      this._lineDash = [];
      rawFillStyleSlot.set(this, '#000000');
      rawStrokeStyleSlot.set(this, '#000000');
      getCtxState(this);
    }

    getLineDash() {
      return this._lineDash.slice();
    }

    setLineDash(segments) {
      this._lineDash = Array.isArray(segments) ? segments.slice() : [];
    }
    get fillStyle() {
      return rawFillStyleSlot.get(this);
    }
    set fillStyle(v) {
      rawFillStyleSlot.set(this, v);
      getCtxState(this).fillStyle = v;
    }
    get strokeStyle() {
      return rawStrokeStyleSlot.get(this);
    }
    set strokeStyle(v) {
      rawStrokeStyleSlot.set(this, v);
      getCtxState(this).strokeStyle = v;
    }
    save() {
      if (!(this instanceof MockOffscreenCanvasRenderingContext2D)) {
        throw new TypeError('Illegal invocation');
      }
      const st = getCtxState(this);
      st.stack.push({ fillStyle: st.fillStyle, strokeStyle: st.strokeStyle });
    }
    restore() {
      if (!(this instanceof MockOffscreenCanvasRenderingContext2D)) {
        throw new TypeError('Illegal invocation');
      }
      const st = getCtxState(this);
      const prev = st.stack.pop();
      if (prev) {
        st.fillStyle = prev.fillStyle;
        st.strokeStyle = prev.strokeStyle;
        rawFillStyleSlot.set(this, prev.fillStyle);
        rawStrokeStyleSlot.set(this, prev.strokeStyle);
      }
    }
    resetTransform() {}
    getTransform() { return new MockDOMMatrix(); }
    clearRect(x, y, w, h) {
      if (!(this instanceof MockOffscreenCanvasRenderingContext2D)) throw new TypeError('Illegal invocation');
      nativeCalls.push({ op: 'clearRect', canvas: this.canvas, x, y, w, h });
    }
    fillRect(x, y, w, h) {
      if (!(this instanceof MockOffscreenCanvasRenderingContext2D)) throw new TypeError('Illegal invocation');
      nativeCalls.push({ op: 'fillRect', canvas: this.canvas, x, y, w, h, fillStyle: rawFillStyleSlot.get(this) });
    }
    fillText(text, x, y) {
      if (!(this instanceof MockOffscreenCanvasRenderingContext2D)) throw new TypeError('Illegal invocation');
      nativeCalls.push({ op: 'fillText', canvas: this.canvas, text, x, y, fillStyle: rawFillStyleSlot.get(this) });
    }
  }

  class MockHTMLCanvasElement {
    constructor({ classes = [], closestMatches = [], isConnected = true, width = 800, height = 1000 } = {}) {
      this.tagName = 'CANVAS';
      this._width = width;
      this._height = height;
      this.isConnected = isConnected;
      this._classes = new Set(classes);
      this._closestMatches = new Set(closestMatches);
      this._ctx = null;
      this.classList = {
        contains: (c) => this._classes.has(c),
        add: (c) => this._classes.add(c),
        remove: (c) => this._classes.delete(c),
      };
      canvasRegistry.push(this);
    }

    get width() {
      return this._width;
    }
    set width(v) {
      this._width = v;
      if (this._ctx) {
        const st = getCtxState(this._ctx);
        st.fillStyle = '#000000';
        st.strokeStyle = '#000000';
        rawFillStyleSlot.set(this._ctx, '#000000');
        rawStrokeStyleSlot.set(this._ctx, '#000000');
        st.stack.length = 0;
        st.a = 1; st.b = 0; st.c = 0; st.d = 1; st.e = 0; st.f = 0;
        this._ctx._lineDash = [];
      }
    }

    get height() {
      return this._height;
    }
    set height(v) {
      this._height = v;
      if (this._ctx) {
        const st = getCtxState(this._ctx);
        st.fillStyle = '#000000';
        st.strokeStyle = '#000000';
        rawFillStyleSlot.set(this._ctx, '#000000');
        rawStrokeStyleSlot.set(this._ctx, '#000000');
        st.stack.length = 0;
        st.a = 1; st.b = 0; st.c = 0; st.d = 1; st.e = 0; st.f = 0;
        this._ctx._lineDash = [];
      }
    }

    closest(selector) {
      for (const part of selector.split(',').map((s) => s.trim())) {
        if (this._closestMatches.has(part)) return { selector: part };
      }
      return null;
    }

    getContext(kind) {
      if (kind !== '2d') return null;
      if (!this._ctx) {
        this._ctx = new MockCanvasRenderingContext2D(this);
      }
      return this._ctx;
    }
  }

  const attrs = new Map([
    ['data-gddm-enabled', initialEnabled],
    ['data-gddm-preset', initialPreset],
  ]);

  function notifyObservers(attributeName) {
    for (const obs of observers) {
      if (!obs.watching) continue;
      if (obs.attributeFilter && !obs.attributeFilter.includes(attributeName)) continue;
      obs.callback([{ type: 'attributes', attributeName, target: documentElement }]);
    }
  }

  const dataset = new Proxy(
    {},
    {
      get(_t, prop) {
        if (prop === 'gddmEnabled') return attrs.get('data-gddm-enabled');
        if (prop === 'gddmPreset') return attrs.get('data-gddm-preset');
        if (prop === 'gddmLightPage') return attrs.get('data-gddm-light-page');
        if (prop === 'gddmDimImages') return attrs.get('data-gddm-dim-images');
        return undefined;
      },
      set(_t, prop, val) {
        if (prop === 'gddmEnabled') {
          attrs.set('data-gddm-enabled', String(val));
          notifyObservers('data-gddm-enabled');
          return true;
        }
        if (prop === 'gddmPreset') {
          attrs.set('data-gddm-preset', String(val));
          notifyObservers('data-gddm-preset');
          return true;
        }
        if (prop === 'gddmLightPage') {
          attrs.set('data-gddm-light-page', String(val));
          notifyObservers('data-gddm-light-page');
          return true;
        }
        if (prop === 'gddmDimImages') {
          attrs.set('data-gddm-dim-images', String(val));
          notifyObservers('data-gddm-dim-images');
          return true;
        }
        return false;
      },
    }
  );

  const documentElement = {
    dataset,
    getAttribute(name) {
      return attrs.has(name) ? attrs.get(name) : null;
    },
    setAttribute(name, val) {
      attrs.set(name, String(val));
      notifyObservers(name);
    },
  };

  const scrollTopHistory = [];
  let _scrollTop = 0;
  const editorNode = {
    style: { paddingTop: '', paddingRight: '' },
    scrollHeight: 2000,
    clientHeight: 800,
    get scrollTop() {
      return _scrollTop;
    },
    set scrollTop(v) {
      _scrollTop = v;
      scrollTopHistory.push(v);
    },
    dispatchEvent() {
      return true;
    },
  };
  const domElements = [];

  class MockCSSStyleSheet {
    constructor() {
      this.cssText = '';
    }
    replaceSync(text) {
      this.cssText = String(text);
    }
  }

  class MockShadowRoot {
    constructor(host, mode) {
      this.host = host;
      this.mode = mode;
      this.adoptedStyleSheets = [];
    }
  }

  class MockElement {
    constructor({ tagName = 'DIV', classes = [], closestMatches = [], isConnected = true } = {}) {
      this.tagName = tagName;
      this.isConnected = isConnected;
      this._classes = new Set(classes);
      this._closestMatches = new Set(closestMatches);
      this.shadowRoot = null;
      this.style = {};
      this.classList = {
        contains: (c) => this._classes.has(c),
        add: (c) => this._classes.add(c),
        remove: (c) => this._classes.delete(c),
      };
      domElements.push(this);
    }
    closest(selector) {
      for (const part of selector.split(',').map((s) => s.trim())) {
        if (this._classes.has(part.replace(/^\./, '')) || this._closestMatches.has(part)) {
          return this;
        }
      }
      return null;
    }
    attachShadow(init) {
      const sr = new MockShadowRoot(this, init?.mode || 'open');
      if (sr.mode === 'open') this.shadowRoot = sr;
      return sr;
    }
  }

  const body = new MockElement({ tagName: 'BODY', classes: ['docs-gm'] });

  const document = {
    documentElement,
    body,
    createElement(tag) {
      if (String(tag).toLowerCase() === 'canvas') {
        createdCanvasCount += 1;
        return new MockHTMLCanvasElement();
      }
      return new MockElement({ tagName: String(tag).toUpperCase() });
    },
    querySelector(sel) {
      if (sel && sel.includes('kix-appview-editor')) return editorNode;
      return null;
    },
    querySelectorAll(sel) {
      if (!sel) return [];
      if (sel.includes('canvas.kix-canvas-tile-content')) {
        return canvasRegistry.filter((c) => c.isConnected && c.classList.contains('kix-canvas-tile-content'));
      }
      const parts = sel.split(',').map((s) => s.trim());
      return domElements.filter((el) =>
        parts.some((p) => el.closest(p))
      );
    },
  };

  class MockMutationObserver {
    constructor(callback) {
      this.callback = callback;
      this.watching = false;
      this.attributeFilter = null;
      observers.add(this);
    }
    observe(_target, opts = {}) {
      this.watching = true;
      this.attributeFilter = opts.attributeFilter || null;
    }
    disconnect() {
      this.watching = false;
    }
  }

  class MockEvent {
    constructor(type) {
      this.type = type;
    }
  }

  const sandbox = {
    console,
    devicePixelRatio,
    Event: MockEvent,
    CustomEvent: MockEvent,
    DOMMatrix: MockDOMMatrix,
    CanvasGradient,
    CanvasPattern,
    Path2D: MockPath2D,
    Element: MockElement,
    ShadowRoot: MockShadowRoot,
    CSSStyleSheet: MockCSSStyleSheet,
    HTMLCanvasElement: MockHTMLCanvasElement,
    CanvasRenderingContext2D: MockCanvasRenderingContext2D,
    OffscreenCanvasRenderingContext2D: MockOffscreenCanvasRenderingContext2D,
    MutationObserver: MockMutationObserver,
    document,
    requestAnimationFrame(cb) {
      const id = ++rafId;
      rafQueue.set(id, cb);
      return id;
    },
    cancelAnimationFrame(id) {
      rafQueue.delete(id);
    },
    addEventListener(type, fn) {
      if (!windowListeners.has(type)) windowListeners.set(type, new Set());
      windowListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      windowListeners.get(type)?.delete(fn);
    },
    dispatchEvent(evt) {
      const listeners = windowListeners.get(evt.type);
      if (listeners) {
        for (const fn of [...listeners]) fn(evt);
      }
      return true;
    },
    matchMedia(query) {
      return {
        media: query,
        get matches() {
          return printMediaMatches;
        },
        addEventListener(type, fn) {
          if (type === 'change') mqlListeners.add(fn);
        },
        removeEventListener(type, fn) {
          if (type === 'change') mqlListeners.delete(fn);
        },
        addListener(fn) {
          mqlListeners.add(fn);
        },
        removeListener(fn) {
          mqlListeners.delete(fn);
        },
      };
    },
  };

  const vmContext = vm.createContext(sandbox);
  const vmGlobal = vm.runInContext('globalThis.window = globalThis; globalThis.self = globalThis; globalThis;', vmContext);

  function loadScripts() {
    vm.runInContext(colorEngineSrc, vmContext, { filename: 'color-engine.js' });
    assert.ok(vmGlobal[COLOR_ENGINE_SYM], 'Expected colorEngine symbol before canvas-engine.js loads');
    vm.runInContext(canvasEngineSrc, vmContext, { filename: 'canvas-engine.js' });
  }

  function flushRAF() {
    let guard = 0;
    while (rafQueue.size > 0 && guard++ < 10) {
      const batch = [...rafQueue.entries()];
      rafQueue.clear();
      for (const [, cb] of batch) cb(performance.now());
    }
  }

  function triggerPrintMedia(matches) {
    printMediaMatches = matches;
    for (const fn of [...mqlListeners]) {
      fn({ matches, media: 'print' });
    }
  }

  return {
    vmContext,
    vmGlobal,
    loadScripts,
    flushRAF,
    triggerPrintMedia,
    MockHTMLCanvasElement,
    MockOffscreenCanvasRenderingContext2D,
    MockElement,
    MockPath2D,
    MockEvent,
    CanvasGradient,
    CanvasPattern,
    documentElement,
    editorNode,
    scrollTopHistory,
    nativeCalls,
    get createdCanvasCount() {
      return createdCanvasCount;
    },
    clearCalls() {
      nativeCalls.length = 0;
    },
  };
}

describe('canvas-engine: Module Handoff & Global Hygiene', () => {
  it('deletes Symbol.for("gddm.colorEngine.v1") immediately and leaks zero globals', () => {
    const env = createMockBrowserEnv();
    const keysBefore = new Set(Object.getOwnPropertyNames(env.vmGlobal));
    env.loadScripts();

    assert.equal(env.vmGlobal[COLOR_ENGINE_SYM], undefined, 'colorEngine symbol must be deleted');
    assert.equal(
      Object.getOwnPropertySymbols(env.vmGlobal).includes(COLOR_ENGINE_SYM),
      false,
      'colorEngine symbol must not remain on globalThis'
    );
    const keysAfter = Object.getOwnPropertyNames(env.vmGlobal);
    const leaked = keysAfter.filter((k) => !keysBefore.has(k));
    assert.deepEqual(leaked, [], `Unexpected global properties leaked: ${leaked.join(', ')}`);
  });

  it('is idempotent if canvas-engine.js is loaded twice', () => {
    const env = createMockBrowserEnv();
    env.loadScripts();
    // Load color-engine + canvas-engine a second time
    env.loadScripts();

    const canvas = new env.MockHTMLCanvasElement({ classes: ['kix-canvas-tile-content'] });
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#000000';
    ctx.fillText('Hello', 10, 20);

    const calls = env.nativeCalls.filter((c) => c.op === 'fillText');
    assert.equal(calls.length, 1, 'Double-patching must not invoke native fillText twice');
    assert.notEqual(calls[0].fillStyle.toLowerCase(), '#000000');
  });
});

describe('canvas-engine: Image/Emoji Preservation & Style Restoration', () => {
  it('never alters drawImage or putImageData calls and keeps emojis/fillText clean', () => {
    const env = createMockBrowserEnv();
    env.loadScripts();

    const canvas = new env.MockHTMLCanvasElement({ classes: ['kix-canvas-tile-content'] });
    const ctx = canvas.getContext('2d');
    const fakePhoto = { width: 100, height: 100, src: 'data:image/png;base64,AAA' };
    const fakeImageData = { width: 10, height: 10, data: new Uint8ClampedArray(400) };

    ctx.fillStyle = '#000000';
    ctx.drawImage(fakePhoto, 0, 0, 100, 100);
    ctx.putImageData(fakeImageData, 10, 10);
    ctx.fillText('🔥🎨📊✅', 20, 40);

    const drawImg = env.nativeCalls.find((c) => c.op === 'drawImage');
    assert.ok(drawImg);
    assert.equal(drawImg.args[0], fakePhoto);
    assert.equal(drawImg.fillStyle, '#000000', 'drawImage must not transform fillStyle');

    const putImg = env.nativeCalls.find((c) => c.op === 'putImageData');
    assert.ok(putImg);
    assert.equal(putImg.args[0], fakeImageData);

    const textCall = env.nativeCalls.find((c) => c.op === 'fillText');
    assert.equal(textCall.text, '🔥🎨📊✅');
    assert.notEqual(textCall.fillStyle.toLowerCase(), '#000000');
    assert.equal(ctx.fillStyle, '#000000', 'ctx.fillStyle getter must always return raw style');
  });

  it('passes CanvasGradient and CanvasPattern through safely without throwing', () => {
    const env = createMockBrowserEnv();
    env.loadScripts();
    const canvas = new env.MockHTMLCanvasElement({ classes: ['kix-canvas-tile-content'] });
    const ctx = canvas.getContext('2d');

    const grad = new env.CanvasGradient();
    const pat = new env.CanvasPattern();
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 100, 100);
    ctx.strokeStyle = pat;
    ctx.strokeRect(0, 0, 50, 50);

    assert.equal(env.nativeCalls[0].fillStyle, grad);
    assert.equal(env.nativeCalls[1].strokeStyle, pat);
  });

  it('preserves raw style stack accurately across save() and restore()', () => {
    const env = createMockBrowserEnv();
    env.loadScripts();
    const canvas = new env.MockHTMLCanvasElement({ classes: ['kix-canvas-tile-content'] });
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#000000';
    ctx.strokeStyle = '#d93025';
    ctx.save();
    ctx.fillStyle = '#1155cc';
    ctx.strokeStyle = '#1a73e8';
    ctx.fillText('Inner', 10, 10);
    assert.equal(ctx.fillStyle, '#1155cc');
    assert.equal(ctx.strokeStyle, '#1a73e8');
    ctx.restore();

    assert.equal(ctx.fillStyle, '#000000');
    assert.equal(ctx.strokeStyle, '#d93025');
    ctx.fillText('Outer', 10, 30);

    const texts = env.nativeCalls.filter((c) => c.op === 'fillText');
    assert.equal(texts.length, 2);
    assert.notEqual(texts[0].fillStyle, texts[1].fillStyle);
  });
});

describe('canvas-engine: Role Classification (HiDPI thin-rule, glyph-shape, surface)', () => {
  it('distinguishes thin borders/underlines (even under scale(2,2)), small glyph bullets, and surfaces', () => {
    const env = createMockBrowserEnv();
    env.loadScripts();
    const canvas = new env.MockHTMLCanvasElement({ classes: ['kix-canvas-tile-content'] });
    const ctx = canvas.getContext('2d');

    // Under HiDPI 2x scaling, a 1.5 CSS-px (3px scaled) or 1px (2px scaled) border is still <= 4.5px
    ctx.save();
    ctx.scale(2, 2);
    // 1. Page surface (#ffffff -> dark page #1e1f22)
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 400, 500);
    // 2. Thin black table border/underline (h = 1 -> scaledH = 2 <= 4.5 -> thin-rule -> light ink, NOT dark surface!)
    ctx.fillStyle = '#000000';
    ctx.fillRect(10, 50, 200, 1);
    // 3. Small black bullet glyph (w = 5, h = 5 -> scaled = 10 <= 18 -> glyph-shape -> light ink)
    ctx.fillStyle = '#000000';
    ctx.fillRect(10, 80, 5, 5);
    // 4. Large black surface fill (w = 100, h = 100 -> scaled = 200 -> surface -> deep dark, NOT bright text!)
    ctx.fillStyle = '#000000';
    ctx.fillRect(10, 120, 100, 100);
    ctx.restore();

    const rects = env.nativeCalls.filter((c) => c.op === 'fillRect');
    assert.equal(rects.length, 4);

    // Page surface should be dark (#1e1f22)
    assert.equal(rects[0].fillStyle.toLowerCase(), '#1e1f22');
    // Thin rule (#000000) must be bright/visible (not #101114/#1e1f22)
    assert.notEqual(rects[1].fillStyle.toLowerCase(), '#000000');
    assert.notEqual(rects[1].fillStyle.toLowerCase(), '#101114');
    // Small bullet (#000000) must be bright/visible
    assert.notEqual(rects[2].fillStyle.toLowerCase(), '#000000');
    assert.notEqual(rects[2].fillStyle.toLowerCase(), '#101114');
    // Large black fill must stay dark (distinct from thin-rule/glyph-shape)
    assert.notEqual(rects[3].fillStyle.toLowerCase(), rects[1].fillStyle.toLowerCase());
  });
});

describe('canvas-engine: Instant Toggle, Preset Switch & Print Safety', () => {
  it('replays active tiles on data-gddm-enabled "1" -> "0" -> "1" and preset switches', () => {
    const env = createMockBrowserEnv({ initialEnabled: '1', initialPreset: 'charcoal' });
    env.loadScripts();

    const canvas = new env.MockHTMLCanvasElement({ classes: ['kix-canvas-tile-content'] });
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 800, 1000);
    ctx.fillStyle = '#000000';
    ctx.fillText('Document text', 40, 60);

    assert.equal(env.nativeCalls[0].fillStyle.toLowerCase(), '#1e1f22'); // charcoal page
    assert.equal(env.nativeCalls[1].fillStyle.toLowerCase(), '#e6e8ec'); // charcoal text

    // Toggle OFF ("0") -> must replay with exact original light colors
    env.clearCalls();
    env.documentElement.dataset.gddmEnabled = '0';
    env.flushRAF();

    const offRect = env.nativeCalls.find((c) => c.op === 'fillRect');
    const offText = env.nativeCalls.find((c) => c.op === 'fillText');
    assert.ok(offRect && offText, 'Expected tile replay on toggle OFF');
    assert.equal(offRect.fillStyle.toLowerCase(), '#ffffff');
    assert.equal(offText.fillStyle.toLowerCase(), '#000000');

    // Toggle ON ("1") + switch to slate -> must replay slate colors
    env.clearCalls();
    env.documentElement.dataset.gddmEnabled = '1';
    env.documentElement.dataset.gddmPreset = 'slate';
    env.flushRAF();

    const slateRect = env.nativeCalls.filter((c) => c.op === 'fillRect').at(-1);
    const slateText = env.nativeCalls.filter((c) => c.op === 'fillText').at(-1);
    assert.equal(slateRect.fillStyle.toLowerCase(), '#181e27');
    assert.equal(slateText.fillStyle.toLowerCase(), '#e4eaf2');

    // Switch to midnight -> must replay midnight colors
    env.clearCalls();
    env.documentElement.dataset.gddmPreset = 'midnight';
    env.flushRAF();

    const midRect = env.nativeCalls.filter((c) => c.op === 'fillRect').at(-1);
    const midText = env.nativeCalls.filter((c) => c.op === 'fillText').at(-1);
    assert.equal(midRect.fillStyle.toLowerCase(), '#131418');
    assert.equal(midText.fillStyle.toLowerCase(), '#eceef2');
  });

  it('replays original light colors on beforeprint and restores dark colors on afterprint', () => {
    const env = createMockBrowserEnv({ initialEnabled: '1', initialPreset: 'charcoal' });
    env.loadScripts();

    const canvas = new env.MockHTMLCanvasElement({ classes: ['kix-canvas-tile-content'] });
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 800, 1000);
    ctx.fillStyle = '#000000';
    ctx.fillText('Printable line', 40, 60);

    env.clearCalls();
    env.vmContext.dispatchEvent(new env.MockEvent('beforeprint'));
    env.flushRAF();

    const printRect = env.nativeCalls.find((c) => c.op === 'fillRect');
    const printText = env.nativeCalls.find((c) => c.op === 'fillText');
    assert.ok(printRect && printText, 'beforeprint must replay tile in light mode');
    assert.equal(printRect.fillStyle.toLowerCase(), '#ffffff');
    assert.equal(printText.fillStyle.toLowerCase(), '#000000');

    env.clearCalls();
    env.vmContext.dispatchEvent(new env.MockEvent('afterprint'));
    env.flushRAF();

    const darkRect = env.nativeCalls.find((c) => c.op === 'fillRect');
    const darkText = env.nativeCalls.find((c) => c.op === 'fillText');
    assert.ok(darkRect && darkText, 'afterprint must restore dark mode');
    assert.equal(darkRect.fillStyle.toLowerCase(), '#1e1f22');
    assert.equal(darkText.fillStyle.toLowerCase(), '#e6e8ec');
  });
});

describe('canvas-engine: Memory Safety & Target Scoping', () => {
  it('completely ignores non-Docs canvases (e.g. color picker) and creates zero offscreen canvases', () => {
    const env = createMockBrowserEnv();
    env.loadScripts();

    const pickerCanvas = new env.MockHTMLCanvasElement({
      closestMatches: ['.docs-material-hsv-color-picker'],
    });
    const unrelatedCanvas = new env.MockHTMLCanvasElement();

    for (const c of [pickerCanvas, unrelatedCanvas]) {
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 200, 200);
      ctx.fillStyle = '#000000';
      ctx.fillText('Picker', 10, 20);
    }

    const rectCalls = env.nativeCalls.filter((c) => c.op === 'fillRect');
    const textCalls = env.nativeCalls.filter((c) => c.op === 'fillText');
    assert.equal(rectCalls[0].fillStyle, '#ffffff');
    assert.equal(rectCalls[1].fillStyle, '#ffffff');
    assert.equal(textCalls[0].fillStyle, '#000000');
    assert.equal(textCalls[1].fillStyle, '#000000');
    assert.equal(env.createdCanvasCount, 0, 'Must create zero offscreen <canvas> elements');
  });

  it('resets op log on clearRect and safely caps unbounded tiles at MAX_OPS_PER_TILE (fallback on resize)', () => {
    const env = createMockBrowserEnv();
    env.loadScripts();

    let resizeEvents = 0;
    env.vmContext.addEventListener('resize', () => {
      resizeEvents += 1;
    });

    const canvas = new env.MockHTMLCanvasElement({
      classes: ['kix-canvas-tile-content'],
      width: 800,
      height: 1000,
    });
    const ctx = canvas.getContext('2d');

    // First draw 100 ops, then clearRect full canvas -> should reset log!
    for (let i = 0; i < 100; i++) {
      ctx.fillStyle = '#000000';
      ctx.fillText(`Old ${i}`, 10, 20);
    }
    ctx.clearRect(0, 0, 800, 1000);
    ctx.fillStyle = '#1155cc';
    ctx.fillText('Fresh', 10, 20);

    env.clearCalls();
    env.documentElement.dataset.gddmEnabled = '0';
    env.flushRAF();

    const replayedTexts = env.nativeCalls.filter((c) => c.op === 'fillText');
    assert.equal(replayedTexts.length, 1, 'clearRect should reset old ops');
    assert.equal(replayedTexts[0].text, 'Fresh');

    // Now test MAX_OPS_PER_TILE overflow (> 4000 ops)
    env.documentElement.dataset.gddmEnabled = '1';
    env.flushRAF();
    ctx.clearRect(0, 0, 800, 1000);
    for (let i = 0; i < 4050; i++) {
      ctx.fillStyle = '#000000';
      ctx.fillText('x', 1, 1);
    }
    env.clearCalls();
    env.documentElement.dataset.gddmEnabled = '0';
    env.flushRAF();

    const overflowTexts = env.nativeCalls.filter((c) => c.op === 'fillText');
    assert.equal(overflowTexts.length, 0, 'Overflowed tile must not replay truncated ops');
    assert.ok(resizeEvents >= 1, 'Overflowed tile should trigger resize fallback');
  });
});

describe('canvas-engine: Overlay Selection, Detached Tiles & Shadow DOM Theming', () => {
  it('classifies translucent canvas selection rectangles as overlay (preserving thin-rule & full-page surface)', () => {
    const env = createMockBrowserEnv({ initialEnabled: '1', initialPreset: 'charcoal' });
    env.loadScripts();

    const canvas = new env.MockHTMLCanvasElement({
      classes: ['kix-canvas-tile-content'],
      width: 800,
      height: 1000,
    });
    const ctx = canvas.getContext('2d');

    // 1. Translucent dark unfocused selection -> overlay (brightened translucent cool-slate, NOT dark surface)
    ctx.fillStyle = 'rgba(0, 0, 0, 0.15)';
    ctx.fillRect(60, 100, 180, 22);

    // 2. Translucent blue selection -> overlay (bright translucent blue)
    ctx.fillStyle = 'rgba(172, 206, 247, 0.55)';
    ctx.fillRect(60, 130, 180, 22);

    // 3. Solid color with ctx.globalAlpha = 0.3 -> overlay
    ctx.globalAlpha = 0.3;
    ctx.fillStyle = '#1a73e8';
    ctx.fillRect(60, 160, 180, 22);
    ctx.globalAlpha = 1;

    // 4. Thin underline with alpha -> stays thin-rule
    ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
    ctx.fillRect(60, 190, 180, 1.5);

    const rects = env.nativeCalls.filter((c) => c.op === 'fillRect');
    assert.equal(rects.length, 4);
    assert.match(rects[0].fillStyle, /^rgba\(/);
    assert.match(rects[1].fillStyle, /^rgba\(/);
    assert.match(rects[2].fillStyle, /^rgba\(/);
    assert.notEqual(rects[0].fillStyle, 'rgba(0, 0, 0, 0.15)');
    // Thin rule keeps higher opacity (0.6) rather than clamped overlay alpha
    assert.ok(rects[3].fillStyle.includes('0.6'), `Expected thin-rule to keep 0.6 alpha, got ${rects[3].fillStyle}`);
  });

  it('replays detached kix-canvas-tile-content tiles drawn during initial load race', () => {
    // Bridge starts with enabled='0' before storage resolves, tile draws while still detached
    const env = createMockBrowserEnv({ initialEnabled: '0', initialPreset: 'charcoal' });
    env.loadScripts();

    const detachedTile = new env.MockHTMLCanvasElement({
      classes: ['kix-canvas-tile-content'],
      isConnected: false,
      width: 800,
      height: 1000,
    });
    const ctx = detachedTile.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 800, 1000);
    ctx.fillStyle = '#000000';
    ctx.fillText('Initial tile before attach', 40, 60);

    assert.equal(env.nativeCalls[0].fillStyle.toLowerCase(), '#ffffff');
    assert.equal(env.nativeCalls[1].fillStyle.toLowerCase(), '#000000');

    // Storage resolves -> bridge sets data-gddm-enabled="1" while tile is still detached
    env.clearCalls();
    env.documentElement.dataset.gddmEnabled = '1';
    env.flushRAF();

    const replayedRect = env.nativeCalls.find((c) => c.op === 'fillRect');
    const replayedText = env.nativeCalls.find((c) => c.op === 'fillText');
    assert.ok(replayedRect && replayedText, 'Detached initial tile must replay on dark-mode activation');
    assert.equal(replayedRect.fillStyle.toLowerCase(), '#1e1f22');
    assert.equal(replayedText.fillStyle.toLowerCase(), '#e6e8ec');
  });

  it('adopts shared CSSStyleSheet on Document Tabs ShadowRoot and updates across dark/preset/light/print', () => {
    const env = createMockBrowserEnv({ initialEnabled: '1', initialPreset: 'charcoal' });
    // Pre-existing open ShadowRoot before canvas-engine runs
    const existingNavHost = new env.MockElement({ closestMatches: ['.navigation-widget'] });
    const existingSr = existingNavHost.attachShadow({ mode: 'open' });

    env.loadScripts();

    // Pre-existing ShadowRoot should be adopted immediately
    assert.equal(existingSr.adoptedStyleSheets.length, 1);
    const sheet = existingSr.adoptedStyleSheets[0];
    assert.ok(sheet.cssText.includes('#283b56'), 'Expected Tab 1 dark pill color in ShadowRoot sheet');
    assert.ok(sheet.cssText.includes('#131417'), 'Expected charcoal workspace token in ShadowRoot sheet');

    // Newly attached ShadowRoot on .navigation-widget host also adopts the shared sheet
    const newNavHost = new env.MockElement({ closestMatches: ['.navigation-widget'] });
    const newSr = newNavHost.attachShadow({ mode: 'open' });
    assert.equal(newSr.adoptedStyleSheets.length, 1);
    assert.equal(newSr.adoptedStyleSheets[0], sheet);

    // Preset switch -> sheet updates
    env.documentElement.dataset.gddmPreset = 'slate';
    env.flushRAF();
    assert.ok(sheet.cssText.includes('#0f141b'), 'Expected slate workspace token after preset switch');

    // Toggle OFF -> sheet cleared
    env.documentElement.dataset.gddmEnabled = '0';
    env.flushRAF();
    assert.equal(sheet.cssText, '', 'Shadow sheet must clear when dark mode disabled');

    // Toggle ON -> sheet restored
    env.documentElement.dataset.gddmEnabled = '1';
    env.flushRAF();
    assert.ok(sheet.cssText.includes('#283b56'), 'Shadow sheet must restore on re-enable');

    // Print safety -> sheet cleared on beforeprint, restored on afterprint
    env.vmContext.dispatchEvent(new env.MockEvent('beforeprint'));
    assert.equal(sheet.cssText, '', 'Shadow sheet must clear on beforeprint');
    env.vmContext.dispatchEvent(new env.MockEvent('afterprint'));
    assert.ok(sheet.cssText.includes('#283b56'), 'Shadow sheet must restore on afterprint');
  });
});

describe('canvas-engine: HiDPI Path2D Icons & Thick Capsule Stroke Pills', () => {
  it('classifies thick light stroke() (lineWidth=20, #e8eaed) as dark neutral surface pill', () => {
    const env = createMockBrowserEnv({ initialEnabled: '1', initialPreset: 'charcoal' });
    env.loadScripts();

    const canvas = new env.MockHTMLCanvasElement({ classes: ['kix-canvas-tile-content'] });
    const ctx = canvas.getContext('2d');
    ctx.strokeStyle = '#e8eaed';
    ctx.lineWidth = 20;
    ctx.beginPath();
    ctx.moveTo(40, 60);
    ctx.lineTo(140, 60);
    ctx.stroke();

    const strokeCall = env.nativeCalls.find((c) => c.op === 'stroke');
    assert.ok(strokeCall);
    assert.notEqual(strokeCall.strokeStyle.toLowerCase(), '#8e98a6');
    // Must be dark surface pill (< 75 RGB), not bright stroke ink (#484d57..#c4c9d4)
    const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(strokeCall.strokeStyle);
    assert.ok(m, `Expected hex pill color, got ${strokeCall.strokeStyle}`);
    assert.ok(parseInt(m[1], 16) < 75 && parseInt(m[2], 16) < 75 && parseInt(m[3], 16) < 75);
  });

  it('classifies HiDPI (dpr=2, scale(2,2)) 20px dark-neutral & dark-navy Path2D icons as bright glyph-shape', () => {
    const env = createMockBrowserEnv({ initialEnabled: '1', initialPreset: 'charcoal', devicePixelRatio: 2 });
    env.loadScripts();

    const canvas = new env.MockHTMLCanvasElement({ classes: ['kix-canvas-tile-content'] });
    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.scale(2, 2);

    // 1. Current path 20x20 icon with dark navy #041e49 (40px device px / dpr 2 = 20 CSS px <= 28)
    ctx.beginPath();
    ctx.rect(10, 10, 20, 20);
    ctx.fillStyle = '#041e49';
    ctx.fill();

    // 2. Path2D built via moveTo/lineTo (20x20) with #1f1f1f
    const builtPath = new env.MockPath2D();
    builtPath.moveTo(50, 10);
    builtPath.lineTo(70, 30);
    ctx.fillStyle = '#1f1f1f';
    ctx.fill(builtPath);

    // 3. Path2D constructed from SVG path string "M..." (no tracked box) with #041e49
    const svgPath = new env.MockPath2D('M10 10 H 26 V 26 H 10 Z');
    ctx.fillStyle = '#041e49';
    ctx.fill(svgPath);

    ctx.restore();

    const fills = env.nativeCalls.filter((c) => c.op === 'fill');
    assert.equal(fills.length, 3);
    for (const f of fills) {
      assert.notEqual(f.fillStyle.toLowerCase(), '#101114', 'Icon must never turn pitch black');
      assert.notEqual(f.fillStyle.toLowerCase(), '#1e1f22', 'Icon must not blend into dark page');
      const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(f.fillStyle);
      assert.ok(m, `Expected bright hex glyph color, got ${f.fillStyle}`);
      const maxC = Math.max(parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16));
      assert.ok(maxC >= 160, `Expected bright glyph ink (>=160), got ${f.fillStyle}`);
    }
  });
});

describe('canvas-engine: Illegal Invocation & Replay Robustness', () => {
  it('replays OffscreenCanvasRenderingContext2D tiles using its own prototype without Illegal invocation', () => {
    const env = createMockBrowserEnv({ initialEnabled: '1', initialPreset: 'charcoal' });
    env.loadScripts();

    const offscreenCanvas = new env.MockHTMLCanvasElement({ classes: ['kix-canvas-tile-content'] });
    const offCtx = new env.MockOffscreenCanvasRenderingContext2D(offscreenCanvas);
    offscreenCanvas.getContext = (kind) => (kind === '2d' ? offCtx : null);

    offCtx.fillStyle = '#ffffff';
    offCtx.fillRect(0, 0, 800, 1000);
    offCtx.fillStyle = '#000000';
    offCtx.fillText('Offscreen line', 20, 40);

    env.clearCalls();
    assert.doesNotThrow(() => {
      env.documentElement.dataset.gddmEnabled = '0';
      env.flushRAF();
    });

    const offRect = env.nativeCalls.find((c) => c.op === 'fillRect');
    const offText = env.nativeCalls.find((c) => c.op === 'fillText');
    assert.ok(offRect && offText, 'OffscreenCanvasRenderingContext2D tile must replay cleanly');
    assert.equal(offRect.fillStyle.toLowerCase(), '#ffffff');
    assert.equal(offText.fillStyle.toLowerCase(), '#000000');
  });

  it('never throws Illegal invocation on foreign-prototype ctx or throwing getContext()', () => {
    const env = createMockBrowserEnv({ initialEnabled: '1', initialPreset: 'charcoal' });
    env.loadScripts();

    let resizeCount = 0;
    env.vmContext.addEventListener('resize', () => {
      resizeCount += 1;
    });

    // 1. Foreign-prototype context (e.g. cross-realm iframe CanvasRenderingContext2D)
    class ForeignContext2D {
      constructor(canvas) {
        this.canvas = canvas;
        this.fillStyle = '#000000';
        this.strokeStyle = '#000000';
      }
      save() {}
      restore() {}
      fillRect() {}
      fillText() {}
    }
    const foreignCanvas = new env.MockHTMLCanvasElement({ classes: ['kix-canvas-tile-content'] });
    const foreignCtx = new ForeignContext2D(foreignCanvas);
    foreignCanvas.getContext = () => foreignCtx;

    // Seed tile via main prototype first so tile is registered in tileLogs, or swap getContext after draw
    const mainCtx = new env.vmContext.CanvasRenderingContext2D(foreignCanvas);
    mainCtx.fillStyle = '#ffffff';
    mainCtx.fillRect(0, 0, 800, 1000);

    // 2. Canvas whose getContext throws (e.g. transferred OffscreenCanvas)
    const transferredCanvas = new env.MockHTMLCanvasElement({ classes: ['kix-canvas-tile-content'] });
    const tCtx = transferredCanvas.getContext('2d');
    tCtx.fillStyle = '#ffffff';
    tCtx.fillRect(0, 0, 800, 1000);
    transferredCanvas.getContext = () => {
      throw new Error('InvalidStateError: Canvas control transferred to Offscreen');
    };

    assert.doesNotThrow(() => {
      env.documentElement.dataset.gddmEnabled = '0';
      env.flushRAF();
    });
    assert.ok(resizeCount >= 1, 'Fallback resize nudge should fire cleanly on unreplayable tiles');
  });
});

describe('canvas-engine: Toggle CTM & Unmatched Restore Guard Safety', () => {
  it('preserves pre-clearRect CTM across dark -> light -> dark toggle without vertical/horizontal shift', () => {
    const env = createMockBrowserEnv({ initialEnabled: '1', initialPreset: 'charcoal' });
    env.loadScripts();

    const canvas = new env.MockHTMLCanvasElement({
      classes: ['kix-canvas-tile-content'],
      width: 800,
      height: 1000,
    });
    const ctx = canvas.getContext('2d');

    ctx.scale(2, 2);
    ctx.translate(40, 24);
    ctx.clearRect(0, 0, 800, 1000);
    ctx.fillStyle = '#000000';
    ctx.fillText('sdgfdsg', 10, 20);

    const origCall = env.nativeCalls.find((c) => c.op === 'fillText' && c.text === 'sdgfdsg');
    assert.deepEqual(origCall.matrix, [2, 0, 0, 2, 80, 48]);

    // Toggle dark -> light ("0")
    env.clearCalls();
    env.documentElement.dataset.gddmEnabled = '0';
    env.flushRAF();

    const lightCall = env.nativeCalls.find((c) => c.op === 'fillText' && c.text === 'sdgfdsg');
    assert.ok(lightCall, 'Expected fillText replay on toggle OFF');
    assert.deepEqual(lightCall.matrix, [2, 0, 0, 2, 80, 48]);
    assert.equal(lightCall.fillStyle.toLowerCase(), '#000000');

    // Toggle light -> dark ("1")
    env.clearCalls();
    env.documentElement.dataset.gddmEnabled = '1';
    env.flushRAF();

    const darkCall = env.nativeCalls.find((c) => c.op === 'fillText' && c.text === 'sdgfdsg');
    assert.ok(darkCall, 'Expected fillText replay on toggle ON');
    assert.deepEqual(darkCall.matrix, [2, 0, 0, 2, 80, 48]);
    assert.equal(darkCall.fillStyle.toLowerCase(), '#e6e8ec');
  });

  it('never pops replayTile guard save() on unmatched restore() and preserves post-restore CTM', () => {
    const env = createMockBrowserEnv({ initialEnabled: '1', initialPreset: 'charcoal' });
    env.loadScripts();

    const canvas = new env.MockHTMLCanvasElement({
      classes: ['kix-canvas-tile-content'],
      width: 800,
      height: 1000,
    });
    const ctx = canvas.getContext('2d');

    // Live outer transform + save BEFORE clearRect
    ctx.save();
    ctx.translate(0, 18);
    ctx.clearRect(0, 0, 800, 1000);
    ctx.fillStyle = '#000000';
    ctx.fillText('line1', 10, 20);
    ctx.restore(); // unmatched relative to post-clearRect log!
    ctx.fillText('line2', 10, 40);

    // Put distinct live CTM on ctx after drawing to verify replayTile guard save/restore keeps live ctx intact
    ctx.translate(123, 456);
    const liveBefore = ctx.getTransform();

    env.clearCalls();
    env.documentElement.dataset.gddmEnabled = '0';
    env.flushRAF();

    const l1 = env.nativeCalls.find((c) => c.op === 'fillText' && c.text === 'line1');
    const l2 = env.nativeCalls.find((c) => c.op === 'fillText' && c.text === 'line2');
    assert.ok(l1 && l2, 'Both pre-restore and post-restore lines must replay');
    assert.deepEqual(l1.matrix, [1, 0, 0, 1, 0, 18]);
    assert.deepEqual(l2.matrix, [1, 0, 0, 1, 0, 0]);

    // Live ctx transform after replay must still match liveBefore (guard save was NOT popped!)
    const liveAfter = ctx.getTransform();
    assert.deepEqual(
      [liveAfter.a, liveAfter.b, liveAfter.c, liveAfter.d, liveAfter.e, liveAfter.f],
      [liveBefore.a, liveBefore.b, liveBefore.c, liveBefore.d, liveBefore.e, liveBefore.f]
    );
  });

  it('preserves extended style properties (shadowBlur, shadowColor, letterSpacing) across toggle replay', () => {
    const env = createMockBrowserEnv({ initialEnabled: '1', initialPreset: 'charcoal' });
    env.loadScripts();

    const canvas = new env.MockHTMLCanvasElement({
      classes: ['kix-canvas-tile-content'],
      width: 800,
      height: 1000,
    });
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#000000';
    ctx.shadowBlur = 4;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.25)';
    ctx.letterSpacing = '1.5px';
    ctx.fillText('styled', 10, 20);

    // Reset live props to defaults before toggling to confirm replay restores the snapshot
    ctx.shadowBlur = 0;
    ctx.shadowColor = 'rgba(0, 0, 0, 0)';
    ctx.letterSpacing = '0px';

    env.clearCalls();
    env.documentElement.dataset.gddmEnabled = '0';
    env.flushRAF();

    const replayed = env.nativeCalls.find((c) => c.op === 'fillText' && c.text === 'styled');
    assert.ok(replayed);
    assert.equal(replayed.shadowBlur, 4);
    assert.equal(replayed.shadowColor, 'rgba(0, 0, 0, 0.25)');
    assert.equal(replayed.letterSpacing, '1.5px');
  });
});

describe('canvas-engine: Clipped clearRect, Direct Refs, reset() & Sync Replay', () => {
  it('ignores clipped clearRect() so partial dirty-band clears never wipe the tile log', () => {
    const env = createMockBrowserEnv({ initialEnabled: '1', initialPreset: 'charcoal' });
    env.loadScripts();

    const canvas = new env.MockHTMLCanvasElement({
      classes: ['kix-canvas-tile-content'],
      width: 800,
      height: 1000,
    });
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 800, 1000);
    ctx.fillStyle = '#000000';
    ctx.fillText('Preserved line', 40, 60);

    // Band-clipped clearRect(0, 0, 800, 1000) must NOT wipe the tile log!
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 100, 800, 40);
    ctx.clip();
    ctx.clearRect(0, 0, 800, 1000);
    ctx.restore();

    env.clearCalls();
    env.documentElement.dataset.gddmEnabled = '0';

    const replayedText = env.nativeCalls.find((c) => c.op === 'fillText' && c.text === 'Preserved line');
    assert.ok(replayedText, 'Clipped clearRect must not wipe prior tile ops');
    assert.equal(replayedText.fillStyle.toLowerCase(), '#000000');
  });

  it('replays temporary Path2D/CanvasGradient without WeakRef eviction and aborts before clearRect if drawImage WeakRef dies', () => {
    const env = createMockBrowserEnv({ initialEnabled: '1', initialPreset: 'charcoal' });
    env.loadScripts();

    const canvas = new env.MockHTMLCanvasElement({
      classes: ['kix-canvas-tile-content'],
      width: 800,
      height: 1000,
    });
    const ctx = canvas.getContext('2d');

    const grad = new env.CanvasGradient();
    const p2d = new env.MockPath2D('M10 10 H 30 V 30 H 10 Z');
    ctx.fillStyle = grad;
    ctx.fill(p2d);

    let clipP2d = new env.MockPath2D();
    clipP2d.rect(0, 0, 400, 400);
    ctx.clip(clipP2d);
    ctx.fillStyle = '#000000';
    ctx.fillText('Under path', 20, 40);

    env.clearCalls();
    env.documentElement.dataset.gddmEnabled = '0';
    assert.ok(env.nativeCalls.find((c) => c.op === 'fill' && c.fillStyle === grad));
    assert.ok(env.nativeCalls.find((c) => c.op === 'fillText' && c.text === 'Under path'));

    // Now test pre-scan abort BEFORE clearRect when a drawImage source WeakRef is dead
    env.documentElement.dataset.gddmEnabled = '1';
    ctx.clearRect(0, 0, 800, 1000);

    // Override WeakRef inside VM momentarily to simulate GC'd image source
    const origWeakRef = env.vmGlobal.WeakRef;
    env.vmGlobal.WeakRef = class DeadWeakRef {
      deref() {
        return undefined;
      }
    };
    ctx.drawImage({ width: 10, height: 10 }, 0, 0);
    env.vmGlobal.WeakRef = origWeakRef;

    env.clearCalls();
    env.documentElement.dataset.gddmEnabled = '0';
    const clearCallsOnAbort = env.nativeCalls.filter((c) => c.op === 'clearRect');
    assert.equal(clearCallsOnAbort.length, 0, 'Dead drawImage WeakRef must abort BEFORE calling clearRect');
  });

  it('hooks ctx.reset() to clear tile ops and reset tracked fillStyle and hasClip', () => {
    const env = createMockBrowserEnv({ initialEnabled: '1', initialPreset: 'charcoal' });
    env.loadScripts();

    const canvas = new env.MockHTMLCanvasElement({
      classes: ['kix-canvas-tile-content'],
      width: 800,
      height: 1000,
    });
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#1155cc';
    ctx.beginPath();
    ctx.rect(0, 0, 100, 100);
    ctx.clip();
    ctx.fillText('Before reset', 10, 20);

    ctx.reset();
    assert.equal(ctx.fillStyle, '#000000');

    env.clearCalls();
    env.documentElement.dataset.gddmEnabled = '0';
    const replayed = env.nativeCalls.filter((c) => c.op === 'fillText');
    assert.equal(replayed.length, 0, 'ctx.reset() must clear old tile ops');
  });

  it('replays active tiles synchronously on toggle and never mutates editor.style.paddingRight on fallback', () => {
    const env = createMockBrowserEnv({ initialEnabled: '1', initialPreset: 'charcoal' });
    env.loadScripts();

    const canvas = new env.MockHTMLCanvasElement({
      classes: ['kix-canvas-tile-content'],
      width: 800,
      height: 1000,
    });
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 800, 1000);
    ctx.fillStyle = '#000000';
    ctx.fillText('Sync toggle line', 20, 40);

    // Synchronous check: DO NOT call env.flushRAF()!
    env.clearCalls();
    env.documentElement.dataset.gddmEnabled = '0';

    const syncRect = env.nativeCalls.find((c) => c.op === 'fillRect');
    const syncText = env.nativeCalls.find((c) => c.op === 'fillText' && c.text === 'Sync toggle line');
    assert.ok(syncRect && syncText, 'Toggle replay must execute synchronously in the MutationObserver turn');
    assert.equal(syncRect.fillStyle.toLowerCase(), '#ffffff');
    assert.equal(syncText.fillStyle.toLowerCase(), '#000000');

    // Overflow fallback must NEVER mutate editorNode.style.paddingRight
    ctx.clearRect(0, 0, 800, 1000);
    for (let i = 0; i < 4050; i++) {
      ctx.fillText('x', 1, 1);
    }
    env.documentElement.dataset.gddmEnabled = '1';
    env.flushRAF();
    assert.equal(env.editorNode.style.paddingRight, '', 'Fallback nudge must never mutate paddingRight');
  });

  it('resets shadowBlur and lineDash between replayed ops when subsequent ops use defaults', () => {
    const env = createMockBrowserEnv({ initialEnabled: '1', initialPreset: 'charcoal' });
    env.loadScripts();

    const canvas = new env.MockHTMLCanvasElement({
      classes: ['kix-canvas-tile-content'],
      width: 600,
      height: 600,
    });
    const ctx = canvas.getContext('2d');

    ctx.strokeStyle = '#ff0000';
    ctx.shadowBlur = 4;
    ctx.setLineDash([4, 2]);
    ctx.stroke(new env.MockPath2D('M 0 0 L 50 50'));

    ctx.strokeStyle = '#000000';
    ctx.shadowBlur = 0;
    ctx.setLineDash([]);
    ctx.stroke(new env.MockPath2D('M 0 20 L 50 70'));

    env.clearCalls();
    env.documentElement.dataset.gddmEnabled = '0';

    const strokes = env.nativeCalls.filter((c) => c.op === 'stroke');
    assert.equal(strokes.length, 2);
    assert.equal(strokes[0].shadowBlur, 4);
    assert.deepEqual([...strokes[0].lineDash], [4, 2]);
    assert.equal(strokes[1].shadowBlur, 0, 'Replay must reset shadowBlur back to 0 for default ops');
    assert.deepEqual([...strokes[1].lineDash], [], 'Replay must reset lineDash back to [] for solid ops');
  });
});

describe('canvas-engine: Keep Page White & Dim Bright Images', () => {
  it('keeps canvas in original light colors when data-gddm-light-page="1" while keeping Shadow DOM dark', () => {
    const env = createMockBrowserEnv({ initialEnabled: '1', initialPreset: 'charcoal' });
    env.loadScripts();

    const navHost = new env.MockElement({ classes: ['navigation-widget'] });
    const sr = navHost.attachShadow({ mode: 'open' });

    const canvas = new env.MockHTMLCanvasElement({
      classes: ['kix-canvas-tile-content'],
      width: 800,
      height: 1000,
    });
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 800, 1000);
    ctx.fillStyle = '#000000';
    ctx.fillText('Paper check', 20, 40);

    // Enable Keep Page White -> canvas replays original light colors while shadow sheet stays dark
    env.clearCalls();
    env.documentElement.dataset.gddmLightPage = '1';

    const rect = env.nativeCalls.find((c) => c.op === 'fillRect');
    const txt = env.nativeCalls.find((c) => c.op === 'fillText' && c.text === 'Paper check');
    assert.ok(rect && txt);
    assert.equal(rect.fillStyle.toLowerCase(), '#ffffff');
    assert.equal(txt.fillStyle.toLowerCase(), '#000000');
    assert.ok(sr.adoptedStyleSheets[0].cssText.includes('color-scheme:dark'), 'Shadow DOM sidebar must stay dark');

    // Disable Keep Page White -> canvas replays back to dark colors
    env.clearCalls();
    env.documentElement.dataset.gddmLightPage = '0';
    const darkRect = env.nativeCalls.find((c) => c.op === 'fillRect');
    assert.notEqual(darkRect.fillStyle.toLowerCase(), '#ffffff');
  });

  it('dims drawImage only when dark mode + dimImages are active and lightPage is off', () => {
    const env = createMockBrowserEnv({ initialEnabled: '1', initialPreset: 'charcoal' });
    env.loadScripts();

    const canvas = new env.MockHTMLCanvasElement({
      classes: ['kix-canvas-tile-content'],
      width: 800,
      height: 600,
    });
    const ctx = canvas.getContext('2d');
    const fakePhoto = { tagName: 'IMG', width: 400, height: 300 };

    // Default (dimImages off): filter stays 'none'
    ctx.filter = 'none';
    ctx.drawImage(fakePhoto, 0, 0);
    assert.equal(env.nativeCalls.at(-1).filter, 'none');

    // Enable dimImages -> replays drawImage with brightness(0.86) and restores ctx.filter
    env.clearCalls();
    env.documentElement.dataset.gddmDimImages = '1';
    const dimmedReplay = env.nativeCalls.find((c) => c.op === 'drawImage');
    assert.ok(dimmedReplay && dimmedReplay.filter.includes('brightness(0.86)'));
    assert.equal(ctx.filter, 'none', 'ctx.filter must be restored after dimmed drawImage');

    // Enable lightPage -> images must NOT be dimmed on white paper
    env.clearCalls();
    env.documentElement.dataset.gddmLightPage = '1';
    const whitePaperDraw = env.nativeCalls.find((c) => c.op === 'drawImage');
    assert.ok(whitePaperDraw && !String(whitePaperDraw.filter).includes('brightness(0.86)'));
  });
});

describe('canvas-engine: Third-Party Proxy getContext Compatibility (Grammarly / Chromium Extensions)', () => {
  function installBlinkBrandCheck(HTMLCanvasCtor, CanvasCtx2DCtor) {
    // Emulate real Blink C++ CanvasRenderingContext2D brand check that throws Illegal invocation on Proxy receivers
    const realInstances = new WeakSet();
    const origGetCtx = HTMLCanvasCtor.prototype.getContext;
    HTMLCanvasCtor.prototype.getContext = function (...args) {
      const ctx = origGetCtx.apply(this, args);
      if (ctx && args[0] === '2d') realInstances.add(ctx);
      return ctx;
    };
    for (const m of ['save', 'restore', 'clearRect', 'fillRect', 'fillText', 'drawImage']) {
      const fn = CanvasCtx2DCtor.prototype[m];
      if (typeof fn !== 'function') continue;
      CanvasCtx2DCtor.prototype[m] = function (...args) {
        if (!realInstances.has(this)) throw new TypeError('Illegal invocation');
        return fn.apply(this, args);
      };
    }
  }

  function installGrammarlyGetContextProxy(HTMLCanvasCtor) {
    const prevGetCtx = HTMLCanvasCtor.prototype.getContext;
    const proxyMap = new WeakMap();
    HTMLCanvasCtor.prototype.getContext = function (...args) {
      const raw = prevGetCtx.apply(this, args);
      if (!raw || args[0] !== '2d') return raw;
      if (proxyMap.has(raw)) return proxyMap.get(raw);
      const px = new Proxy(raw, {
        get(target, prop) {
          const val = target[prop];
          return typeof val === 'function' ? (...a) => val.apply(target, a) : val;
        },
        set(target, prop, value) {
          target[prop] = value;
          return true;
        },
      });
      proxyMap.set(raw, px);
      return px;
    };
  }

  it('replays dark toggle, Keep Page White, and Dim Images when Grammarly Proxy wraps getContext AFTER canvas-engine loads', () => {
    const env = createMockBrowserEnv({ initialEnabled: '1', initialPreset: 'charcoal' });
    installBlinkBrandCheck(env.MockHTMLCanvasElement, env.vmContext.CanvasRenderingContext2D);
    env.loadScripts();

    // Simulate Grammarly wrapping getContext AFTER True Docs loaded at document_start
    installGrammarlyGetContextProxy(env.MockHTMLCanvasElement);

    const canvas = new env.MockHTMLCanvasElement({
      classes: ['kix-canvas-tile-content'],
      width: 1143,
      height: 1479,
    });
    const proxyCtx = canvas.getContext('2d');
    // Confirm the proxy itself throws Illegal invocation on native save (exact Vivaldi + Grammarly condition)
    assert.throws(() => env.vmContext.CanvasRenderingContext2D.prototype.save.call(proxyCtx), /Illegal invocation/);

    const photo = { tagName: 'IMG', width: 600, height: 400 };
    proxyCtx.fillStyle = '#ffffff';
    proxyCtx.fillRect(0, 0, 1143, 1479);
    proxyCtx.fillStyle = '#000000';
    proxyCtx.fillText('Grammarly compatible text', 40, 80);
    proxyCtx.drawImage(photo, 40, 120);

    // Toggle Keep Page White -> must replay without Illegal invocation!
    env.clearCalls();
    env.documentElement.dataset.gddmLightPage = '1';
    const whiteRect = env.nativeCalls.find((c) => c.op === 'fillRect');
    const blackText = env.nativeCalls.find((c) => c.op === 'fillText' && c.text === 'Grammarly compatible text');
    assert.ok(whiteRect && blackText, 'Keep Page White must replay through unproxied ctx');
    assert.equal(whiteRect.fillStyle.toLowerCase(), '#ffffff');
    assert.equal(blackText.fillStyle.toLowerCase(), '#000000');

    // Switch back to dark + enable Dim Images -> must dim drawImage cleanly!
    env.clearCalls();
    env.documentElement.dataset.gddmLightPage = '0';
    env.documentElement.dataset.gddmDimImages = '1';
    const dimmed = env.nativeCalls.filter((c) => c.op === 'drawImage').at(-1);
    assert.ok(dimmed && dimmed.filter.includes('brightness(0.86)'), 'Dim bright images must replay through unproxied ctx');
  });

  it('replays cleanly even when Grammarly Proxy wrapped getContext BEFORE canvas-engine loaded', () => {
    const env = createMockBrowserEnv({ initialEnabled: '1', initialPreset: 'charcoal' });
    installBlinkBrandCheck(env.MockHTMLCanvasElement, env.vmContext.CanvasRenderingContext2D);

    // Simulate Grammarly loading FIRST (before canvas-engine captures origGetContext!)
    installGrammarlyGetContextProxy(env.MockHTMLCanvasElement);
    env.loadScripts();

    const canvas = new env.MockHTMLCanvasElement({
      classes: ['kix-canvas-tile-content'],
      width: 1143,
      height: 1479,
    });
    const proxyCtx = canvas.getContext('2d');
    proxyCtx.fillStyle = '#ffffff';
    proxyCtx.fillRect(0, 0, 1143, 1479);
    proxyCtx.fillStyle = '#000000';
    proxyCtx.fillText('Loaded after Grammarly', 40, 80);

    // Toggle Keep Page White -> must use captured tile.ctxRef (real unproxied ctx) without Illegal invocation!
    env.clearCalls();
    env.documentElement.dataset.gddmLightPage = '1';
    const whiteRect = env.nativeCalls.find((c) => c.op === 'fillRect');
    assert.ok(whiteRect, 'Replay must succeed via captured tile.ctxRef even when Grammarly loaded first');
    assert.equal(whiteRect.fillStyle.toLowerCase(), '#ffffff');

    // Toggle Dark Mode off -> must also replay cleanly!
    env.clearCalls();
    env.documentElement.dataset.gddmLightPage = '0';
    env.documentElement.dataset.gddmEnabled = '0';
    const lightOffRect = env.nativeCalls.filter((c) => c.op === 'fillRect').at(-1);
    assert.equal(lightOffRect.fillStyle.toLowerCase(), '#ffffff');
  });

  it('aborts replay before clearRect when a recorded ImageBitmap has been closed (width/height 0)', () => {
    const env = createMockBrowserEnv({ initialEnabled: '1', initialPreset: 'charcoal' });
    class MockImageBitmap {
      constructor(w, h) {
        this.width = w;
        this.height = h;
      }
      close() {
        this.width = 0;
        this.height = 0;
      }
    }
    env.vmContext.ImageBitmap = MockImageBitmap;
    env.loadScripts();

    let resizeCount = 0;
    env.vmContext.addEventListener('resize', () => { resizeCount += 1; });

    const canvas = new env.MockHTMLCanvasElement({
      classes: ['kix-canvas-tile-content'],
      width: 800,
      height: 600,
    });
    const ctx = canvas.getContext('2d');
    const bmp = new MockImageBitmap(400, 300);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 800, 600);
    ctx.drawImage(bmp, 20, 20);

    // Close the ImageBitmap before toggling dark mode
    bmp.close();
    env.clearCalls();
    env.documentElement.dataset.gddmEnabled = '0';

    const clears = env.nativeCalls.filter((c) => c.op === 'clearRect');
    assert.equal(clears.length, 0, 'Replay must abort before clearRect on closed ImageBitmap');
    assert.ok(resizeCount >= 1, 'Fallback nudge should trigger on unreplayable closed ImageBitmap');
  });

  it('resets cached native fillStyle/strokeStyle and lineDash when canvas.width or height is reassigned', () => {
    const env = createMockBrowserEnv({ initialEnabled: '1', initialPreset: 'charcoal' });
    env.loadScripts();

    const canvas = new env.MockHTMLCanvasElement({
      classes: ['kix-canvas-tile-content'],
      width: 800,
      height: 1000,
    });
    const ctx = canvas.getContext('2d');

    // Draw dark-mode text and dashed stroke so lazy native caches are populated
    ctx.fillStyle = '#000000';
    ctx.fillText('Before resize', 20, 40);
    ctx.setLineDash([6, 3]);
    ctx.strokeStyle = '#000000';
    ctx.strokeRect(20, 50, 100, 1);

    // Reassigning canvas.width resets native 2D context state per HTML spec
    canvas.width = 800;
    env.clearCalls();

    // Draw #000000 text again without reassigning fillStyle -> must re-apply transformed light color!
    ctx.fillText('After resize', 20, 40);
    ctx.strokeRect(20, 50, 100, 1);

    const textCall = env.nativeCalls.find((c) => c.op === 'fillText');
    assert.ok(textCall, 'Expected fillText call after resize');
    assert.equal(
      textCall.fillStyle.toLowerCase(),
      '#e6e8ec',
      'Post-resize #000000 fillText must not draw black on dark page due to stale nf cache'
    );

    // Replay into light mode -> post-resize stroke must replay with empty lineDash (no pre-resize [6, 3] leak)
    env.clearCalls();
    env.documentElement.dataset.gddmEnabled = '0';
    const replayedStroke = env.nativeCalls.find((c) => c.op === 'strokeRect');
    assert.ok(replayedStroke, 'Expected strokeRect replay after resize');
    assert.deepEqual(
      ctx.getLineDash(),
      [],
      'Post-resize replay must not leak pre-resize lineDash [6, 3]'
    );
  });
});
