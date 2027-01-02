import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const swSrc = fs.readFileSync(path.join(rootDir, 'extension/background/service-worker.js'), 'utf8');
const bridgeSrc = fs.readFileSync(path.join(rootDir, 'extension/content/bridge.js'), 'utf8');

function createExtensionHarness({
  initialStorage = { enabled: true, preset: 'charcoal' },
  configuredShortcut = '',
  startTimeMs = 10_000,
  systemDark = false,
} = {}) {
  let nowMs = startTimeMs;
  let isSystemDark = Boolean(systemDark);
  const mqlListeners = new Set();
  const store = { ...initialStorage };
  const storageListeners = new Set();
  const commandListeners = new Set();
  const messageListeners = new Set();
  const badgeHistory = [];
  const sentMessages = [];
  let currentShortcut = configuredShortcut;
  let forceSendMessageError = null;
  let activeLastError = null;
  let disableSendMessage = false;

  const chromeSw = {
    runtime: {
      id: 'gddm-test-ext-id',
      onInstalled: { addListener() {} },
      onStartup: { addListener() {} },
      onMessage: { addListener: (fn) => messageListeners.add(fn) },
    },
    commands: {
      onCommand: { addListener: (fn) => commandListeners.add(fn) },
      getAll: async () => [{ name: 'toggle-dark-mode', shortcut: currentShortcut }],
    },
    action: {
      setBadgeText: async (opts) => badgeHistory.push({ fn: 'setBadgeText', ...opts }),
      setBadgeBackgroundColor: async (opts) => badgeHistory.push({ fn: 'setBadgeBackgroundColor', ...opts }),
      setBadgeTextColor: async (opts) => badgeHistory.push({ fn: 'setBadgeTextColor', ...opts }),
    },
    storage: {
      onChanged: { addListener: (fn) => storageListeners.add(fn) },
      local: {
        get(keys, cb) {
          const result = {};
          if (Array.isArray(keys)) {
            for (const k of keys) {
              if (k in store) result[k] = store[k];
            }
          } else if (keys && typeof keys === 'object') {
            for (const [k, defVal] of Object.entries(keys)) {
              result[k] = k in store ? store[k] : defVal;
            }
          }
          if (typeof cb === 'function') {
            activeLastError = null;
            cb(result);
            return undefined;
          }
          return Promise.resolve(result);
        },
        set(items, cb) {
          const changes = {};
          for (const [k, v] of Object.entries(items)) {
            const oldValue = store[k];
            store[k] = v;
            changes[k] = { oldValue, newValue: v };
          }
          for (const fn of [...storageListeners]) {
            fn(changes, 'local');
          }
          if (typeof cb === 'function') {
            cb();
            return undefined;
          }
          return Promise.resolve();
        },
      },
    },
  };

  const chromeBridge = {
    runtime: {
      id: 'gddm-test-ext-id',
      get lastError() {
        return activeLastError;
      },
      sendMessage(message, cb) {
        sentMessages.push(message?.type || String(message));
        if (disableSendMessage) {
          throw new Error('sendMessage unavailable');
        }
        if (forceSendMessageError) {
          if (typeof cb === 'function') {
            activeLastError = forceSendMessageError;
            try {
              cb(undefined);
            } finally {
              activeLastError = null;
            }
          }
          return;
        }
        let responded = false;
        const sendResponse = (resp) => {
          if (responded) return;
          responded = true;
          if (typeof cb === 'function') cb(resp);
        };
        for (const fn of [...messageListeners]) {
          fn(message, { id: chromeBridge.runtime.id }, sendResponse);
        }
      },
    },
    storage: chromeSw.storage,
  };

  class MockDate extends Date {
    static now() {
      return nowMs;
    }
  }

  function makeEventTarget() {
    const listeners = new Map();
    return {
      addEventListener(type, fn, capture = false) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push({ fn, capture: Boolean(capture) });
      },
      removeEventListener(type, fn, capture = false) {
        const list = listeners.get(type);
        if (!list) return;
        const idx = list.findIndex((item) => item.fn === fn && item.capture === Boolean(capture));
        if (idx !== -1) list.splice(idx, 1);
      },
      dispatchEvent(evt) {
        const list = listeners.get(evt.type) || [];
        for (const { fn } of [...list]) {
          fn(evt);
        }
      },
    };
  }

  const winTarget = makeEventTarget();
  const docTarget = makeEventTarget();
  const iframes = [];

  const document = {
    documentElement: { dataset: {} },
    visibilityState: 'visible',
    addEventListener: docTarget.addEventListener,
    removeEventListener: docTarget.removeEventListener,
    querySelectorAll(sel) {
      if (sel && sel.includes('docs-texteventtarget-iframe')) {
        return iframes;
      }
      return [];
    },
  };

  const swContext = vm.createContext({
    chrome: chromeSw,
    Date: MockDate,
    Set,
    Map,
    Promise,
    Object,
    Boolean,
    String,
    console,
  });

  const intervals = new Map();
  let intervalSeq = 0;

  const bridgeSandbox = {
    chrome: chromeBridge,
    Date: MockDate,
    Set,
    Map,
    WeakSet,
    Promise,
    Object,
    Array,
    Boolean,
    String,
    RegExp,
    Error,
    document,
    addEventListener: winTarget.addEventListener,
    removeEventListener: winTarget.removeEventListener,
    dispatchEvent: winTarget.dispatchEvent,
    setInterval(fn, ms) {
      const id = ++intervalSeq;
      intervals.set(id, { fn, ms });
      return id;
    },
    clearInterval(id) {
      intervals.delete(id);
    },
    matchMedia(query) {
      return {
        media: query,
        get matches() {
          return query.includes('dark') ? isSystemDark : false;
        },
        addEventListener(type, fn) {
          if (type === 'change') mqlListeners.add(fn);
        },
        removeEventListener(type, fn) {
          if (type === 'change') mqlListeners.delete(fn);
        },
      };
    },
    console,
  };
  const bridgeContext = vm.createContext(bridgeSandbox);
  vm.runInContext('globalThis.window = globalThis;', bridgeContext);

  vm.runInContext(swSrc, swContext, { filename: 'service-worker.js' });
  vm.runInContext(bridgeSrc, bridgeContext, { filename: 'bridge.js' });

  function createKeyEvent({
    code = 'KeyD',
    key = 'D',
    altKey = false,
    shiftKey = false,
    ctrlKey = false,
    metaKey = false,
    repeat = false,
    isComposing = false,
    keyCode = 68,
  } = {}) {
    let defaultPrevented = false;
    let propagationStopped = false;
    return {
      type: 'keydown',
      code,
      key,
      altKey,
      shiftKey,
      ctrlKey,
      metaKey,
      repeat,
      isComposing,
      keyCode,
      preventDefault() {
        defaultPrevented = true;
      },
      stopPropagation() {
        propagationStopped = true;
      },
      get defaultPrevented() {
        return defaultPrevented;
      },
      get propagationStopped() {
        return propagationStopped;
      },
    };
  }

  function addTextIframe() {
    const iframeWin = makeEventTarget();
    const iframe = {
      contentWindow: iframeWin,
      contentDocument: { documentElement: {} },
    };
    iframes.push(iframe);
    return iframeWin;
  }

  async function flushMicrotasks() {
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
  }

  return {
    store,
    document,
    badgeHistory,
    sentMessages,
    chromeBridge,
    winTarget,
    docTarget,
    messageListeners,
    commandListeners,
    addTextIframe,
    createKeyEvent,
    flushMicrotasks,
    advanceTime(ms) {
      nowMs += ms;
    },
    setSystemDark(next) {
      isSystemDark = Boolean(next);
      for (const fn of [...mqlListeners]) {
        fn({ matches: isSystemDark });
      }
    },
    setSystemDarkSilent(next) {
      isSystemDark = Boolean(next);
    },
    tickIntervals() {
      for (const entry of [...intervals.values()]) entry.fn();
    },
    activeIntervalCount() {
      return intervals.size;
    },
    setConfiguredShortcut(next) {
      currentShortcut = next;
    },
    setLastError(err) {
      forceSendMessageError = err;
    },
    setDisableSendMessage(flag) {
      disableSendMessage = flag;
    },
    async fireCommand(cmd = 'toggle-dark-mode') {
      for (const fn of [...commandListeners]) {
        await fn(cmd);
      }
    },
    sendForeignMessage(message, senderId = 'evil-other-extension') {
      let resp = null;
      let returned = false;
      for (const fn of [...messageListeners]) {
        const res = fn(message, { id: senderId }, (r) => {
          resp = r;
        });
        if (res) returned = true;
      }
      return { resp, returned };
    },
  };
}

describe('shortcut-bridge: Cross-Browser Keyboard Shortcut & Deduplication', () => {
  it('toggles dark mode on Alt+Shift+D keydown on top window even when chrome.commands never fires (Vivaldi)', async () => {
    const h = createExtensionHarness({ initialStorage: { enabled: true, preset: 'charcoal' } });
    await h.flushMicrotasks();
    assert.equal(h.document.documentElement.dataset.gddmEnabled, '1');

    const evt = h.createKeyEvent({ altKey: true, shiftKey: true, code: 'KeyD', key: 'D' });
    h.winTarget.dispatchEvent(evt);
    await h.flushMicrotasks();

    assert.equal(evt.defaultPrevented, true);
    assert.equal(evt.propagationStopped, true);
    assert.equal(h.store.enabled, false);
    assert.equal(h.document.documentElement.dataset.gddmEnabled, '0');

    h.advanceTime(300);
    const evt2 = h.createKeyEvent({ altKey: true, shiftKey: true, code: 'KeyD', key: 'D' });
    h.winTarget.dispatchEvent(evt2);
    await h.flushMicrotasks();

    assert.equal(h.store.enabled, true);
    assert.equal(h.document.documentElement.dataset.gddmEnabled, '1');
  });

  it('attaches to same-origin iframe.docs-texteventtarget-iframe on blur/DOMContentLoaded and toggles cleanly', async () => {
    const h = createExtensionHarness({ initialStorage: { enabled: true, preset: 'charcoal' } });
    await h.flushMicrotasks();

    const iframeWin = h.addTextIframe();
    // Simulate Google Docs focusing the hidden typing iframe (fires window blur)
    h.winTarget.dispatchEvent({ type: 'blur' });

    const evt = h.createKeyEvent({ altKey: true, shiftKey: true, code: 'KeyD', key: 'D' });
    iframeWin.dispatchEvent(evt);
    await h.flushMicrotasks();

    assert.equal(evt.defaultPrevented, true);
    assert.equal(evt.propagationStopped, true);
    assert.equal(h.store.enabled, false);
    assert.equal(h.document.documentElement.dataset.gddmEnabled, '0');
  });

  it('triggers across non-English & macOS Option+Shift+D layouts via physical event.code', async () => {
    const h = createExtensionHarness({ initialStorage: { enabled: true, preset: 'charcoal' } });
    await h.flushMicrotasks();

    // Thai keyboard layout produces 'ฏ' for KeyD + Shift
    const thaiEvt = h.createKeyEvent({ altKey: true, shiftKey: true, code: 'KeyD', key: 'ฏ' });
    h.winTarget.dispatchEvent(thaiEvt);
    await h.flushMicrotasks();
    assert.equal(h.store.enabled, false);

    // macOS Option+Shift+D produces 'Î' for KeyD + Alt + Shift
    h.advanceTime(300);
    const macEvt = h.createKeyEvent({ altKey: true, shiftKey: true, code: 'KeyD', key: 'Î' });
    h.winTarget.dispatchEvent(macEvt);
    await h.flushMicrotasks();
    assert.equal(h.store.enabled, true);
  });

  it('ignores repeat, composing (IME), and AltGr (ctrl+alt+shift) false positives', async () => {
    const h = createExtensionHarness({ initialStorage: { enabled: true, preset: 'charcoal' } });
    await h.flushMicrotasks();

    for (const bad of [
      { altKey: true, shiftKey: true, code: 'KeyD', key: 'D', repeat: true },
      { altKey: true, shiftKey: true, code: 'KeyD', key: 'D', isComposing: true },
      { altKey: true, shiftKey: true, code: 'KeyD', key: 'D', keyCode: 229 },
      { ctrlKey: true, altKey: true, shiftKey: true, code: 'KeyD', key: 'D' },
    ]) {
      const evt = h.createKeyEvent(bad);
      h.winTarget.dispatchEvent(evt);
      await h.flushMicrotasks();
      assert.equal(evt.defaultPrevented, false);
      assert.equal(h.store.enabled, true);
    }
  });

  it('deduplicates concurrent chrome.commands.onCommand + DOM keydown within 120ms and allows rapid spamming from the same source', async () => {
    const h = createExtensionHarness({ initialStorage: { enabled: true, preset: 'charcoal' } });
    await h.flushMicrotasks();

    // 1. Fire BOTH chrome.commands.onCommand AND bridge keydown back-to-back within <120ms -> toggle ONCE
    const pCmd = h.fireCommand('toggle-dark-mode');
    const evt = h.createKeyEvent({ altKey: true, shiftKey: true, code: 'KeyD', key: 'D' });
    h.winTarget.dispatchEvent(evt);
    await pCmd;
    await h.flushMicrotasks();

    assert.equal(h.store.enabled, false, 'Concurrent command + keydown must toggle EXACTLY ONCE');

    // 2. Spamming 5 rapid keydowns from the SAME source (0ms–10ms apart, well under 120ms) -> ALL 5 execute!
    for (let i = 0; i < 5; i += 1) {
      h.advanceTime(10);
      h.winTarget.dispatchEvent(h.createKeyEvent({ altKey: true, shiftKey: true, code: 'KeyD', key: 'D' }));
    }
    await h.flushMicrotasks();
    assert.equal(h.store.enabled, true, '5 rapid same-source toggles from false must end at true');

    // 3. Same DOM event object dispatched twice (e.g. iframe contentWindow + contentDocument) toggles ONCE
    const sharedEvt = h.createKeyEvent({ altKey: true, shiftKey: true, code: 'KeyD', key: 'D' });
    h.winTarget.dispatchEvent(sharedEvt);
    h.winTarget.dispatchEvent(sharedEvt);
    await h.flushMicrotasks();
    assert.equal(h.store.enabled, false, 'Duplicate dispatch of exact same event object must toggle once');
  });

  it('supports custom shortcuts (Ctrl+Shift+K, macOS ⌥⇧K / ⌘⇧D), empty fallback, and visibilitychange refresh', async () => {
    // 1. Custom Windows/Linux shortcut Ctrl+Shift+K
    const h = createExtensionHarness({
      initialStorage: { enabled: true, preset: 'charcoal' },
      configuredShortcut: 'Ctrl+Shift+K',
    });
    await h.flushMicrotasks();

    // Default Alt+Shift+D should NOT match when Ctrl+Shift+K is configured
    h.winTarget.dispatchEvent(h.createKeyEvent({ altKey: true, shiftKey: true, code: 'KeyD', key: 'D' }));
    await h.flushMicrotasks();
    assert.equal(h.store.enabled, true);

    h.winTarget.dispatchEvent(h.createKeyEvent({ ctrlKey: true, shiftKey: true, code: 'KeyK', key: 'K' }));
    await h.flushMicrotasks();
    assert.equal(h.store.enabled, false);

    // 2. Refresh on visibilitychange -> macOS Unicode symbol format '⌘⇧D'
    h.advanceTime(300);
    h.setConfiguredShortcut('⌘⇧D');
    h.document.visibilityState = 'visible';
    h.docTarget.dispatchEvent({ type: 'visibilitychange' });
    await h.flushMicrotasks();

    h.winTarget.dispatchEvent(h.createKeyEvent({ metaKey: true, shiftKey: true, code: 'KeyD', key: 'D' }));
    await h.flushMicrotasks();
    assert.equal(h.store.enabled, true);

    // 3. macOS '⌥⇧K'
    h.advanceTime(300);
    h.setConfiguredShortcut('⌥⇧K');
    h.docTarget.dispatchEvent({ type: 'visibilitychange' });
    await h.flushMicrotasks();

    h.winTarget.dispatchEvent(h.createKeyEvent({ altKey: true, shiftKey: true, code: 'KeyK', key: 'K' }));
    await h.flushMicrotasks();
    assert.equal(h.store.enabled, false);

    // 4. Empty shortcut '' falls back cleanly to Alt+Shift+D
    h.advanceTime(300);
    h.setConfiguredShortcut('');
    h.docTarget.dispatchEvent({ type: 'visibilitychange' });
    await h.flushMicrotasks();

    h.winTarget.dispatchEvent(h.createKeyEvent({ altKey: true, shiftKey: true, code: 'KeyD', key: 'D' }));
    await h.flushMicrotasks();
    assert.equal(h.store.enabled, true);
  });

  it('falls back to direct chrome.storage.local toggle if runtime.sendMessage fails with lastError', async () => {
    const h = createExtensionHarness({ initialStorage: { enabled: true, preset: 'charcoal' } });
    await h.flushMicrotasks();

    h.setLastError({ message: 'Could not establish connection. Receiving end does not exist.' });
    const evt = h.createKeyEvent({ altKey: true, shiftKey: true, code: 'KeyD', key: 'D' });
    h.winTarget.dispatchEvent(evt);
    await h.flushMicrotasks();

    assert.equal(h.store.enabled, false);
    assert.equal(h.document.documentElement.dataset.gddmEnabled, '0');
  });

  it('rejects runtime messages from foreign extension sender IDs in service-worker.js', async () => {
    const h = createExtensionHarness({ initialStorage: { enabled: true, preset: 'charcoal' } });
    await h.flushMicrotasks();

    const { resp, returned } = h.sendForeignMessage({ type: 'gddm:toggle-shortcut' }, 'untrusted-ext-id');
    await h.flushMicrotasks();

    assert.equal(returned, false);
    assert.equal(resp, null);
    assert.equal(h.store.enabled, true);
  });

  it('throttles visibilitychange shortcut refreshes within 200ms and deduplicates redundant badge IPC calls', async () => {
    const h = createExtensionHarness({
      initialStorage: { enabled: true, preset: 'charcoal' },
      configuredShortcut: 'Alt+Shift+D',
    });
    await h.flushMicrotasks();
    const initialGetCount = h.sentMessages.filter((t) => t === 'gddm:get-shortcut').length;
    assert.equal(initialGetCount, 1);

    // Rapid burst of visibilitychange events within < 200ms should be throttled
    h.document.visibilityState = 'visible';
    h.advanceTime(50);
    h.docTarget.dispatchEvent({ type: 'visibilitychange' });
    h.advanceTime(50);
    h.docTarget.dispatchEvent({ type: 'visibilitychange' });
    await h.flushMicrotasks();
    assert.equal(
      h.sentMessages.filter((t) => t === 'gddm:get-shortcut').length,
      1,
      'visibilitychange within 200ms must not emit duplicate gddm:get-shortcut messages',
    );

    // After > 200ms, visibilitychange refreshes shortcut again
    h.advanceTime(250);
    h.docTarget.dispatchEvent({ type: 'visibilitychange' });
    await h.flushMicrotasks();
    assert.equal(h.sentMessages.filter((t) => t === 'gddm:get-shortcut').length, 2);

    // Re-writing the same enabled value must not emit redundant setBadgeText calls
    const badgeCountBefore = h.badgeHistory.length;
    await h.fireCommand('toggle-dark-mode');
    await h.flushMicrotasks();
    const badgeCountAfterToggle = h.badgeHistory.length;
    assert.ok(badgeCountAfterToggle > badgeCountBefore);

    // Writing the already-active state via storage must skip duplicate setBadgeText IPC
    await h.chromeBridge.storage.local.set({ enabled: h.store.enabled });
    await h.flushMicrotasks();
    assert.equal(h.badgeHistory.length, badgeCountAfterToggle, 'Redundant enabled value must skip setBadgeText');
  });

  it('follows OS prefers-color-scheme live in auto mode, sets AUTO badge, and exits auto on manual shortcut', async () => {
    const h = createExtensionHarness({
      initialStorage: { enabled: false, mode: 'auto', preset: 'charcoal' },
      configuredShortcut: 'Alt+Shift+D',
      systemDark: false,
    });
    await h.flushMicrotasks();
    assert.equal(h.document.documentElement.dataset.gddmEnabled, '0', 'Auto mode in light OS starts light');

    // OS switches to dark -> DOM updates immediately without storage write
    h.setSystemDark(true);
    assert.equal(h.document.documentElement.dataset.gddmEnabled, '1', 'Auto mode flips to dark when OS turns dark');

    // OS switches back to light -> DOM updates immediately
    h.setSystemDark(false);
    assert.equal(h.document.documentElement.dataset.gddmEnabled, '0', 'Auto mode flips to light when OS turns light');

    // Setting mode: 'auto' via storage triggers AUTO badge in service worker
    await h.chromeBridge.storage.local.set({ mode: 'auto', enabled: false });
    await h.flushMicrotasks();
    const lastBadge = [...h.badgeHistory].reverse().find((b) => b.fn === 'setBadgeText');
    assert.equal(lastBadge && lastBadge.text, 'AUTO', 'Service worker must show AUTO badge in auto mode');

    // Manual shortcut after OS turns dark must toggle OFF (not no-op to ON)
    h.setSystemDark(true);
    await h.flushMicrotasks();
    assert.equal(h.document.documentElement.dataset.gddmEnabled, '1');
    h.advanceTime(250);
    h.winTarget.dispatchEvent(h.createKeyEvent({ altKey: true, shiftKey: true, code: 'KeyD', key: 'D' }));
    await h.flushMicrotasks();
    assert.equal(h.store.mode, 'off');
    assert.equal(h.store.enabled, false);
    assert.equal(h.document.documentElement.dataset.gddmEnabled, '0');

    // Switching from auto (dark) -> on with only ch.mode must clear badge (not set OFF)
    await h.chromeBridge.storage.local.set({ mode: 'auto', enabled: true });
    await h.flushMicrotasks();
    await h.chromeBridge.storage.local.set({ mode: 'on' });
    await h.flushMicrotasks();
    const afterOnBadge = [...h.badgeHistory].reverse().find((b) => b.fn === 'setBadgeText');
    assert.equal(afterOnBadge && afterOnBadge.text, '', 'Switching auto -> on must clear badge');
  });

  it('detects OS/browser theme changes in auto mode even when Vivaldi drops matchMedia change events, and pauses polling when hidden or not in auto', async () => {
    const h = createExtensionHarness({
      initialStorage: { enabled: true, mode: 'auto', preset: 'charcoal' },
      configuredShortcut: 'Alt+Shift+D',
      systemDark: true,
    });
    await h.flushMicrotasks();
    assert.equal(h.document.documentElement.dataset.gddmEnabled, '1');
    assert.equal(h.activeIntervalCount(), 1, 'Visible auto mode should arm fallback watcher');

    // Simulate Vivaldi flipping OS/Website Appearance to light WITHOUT firing matchMedia change
    h.setSystemDarkSilent(false);
    h.tickIntervals();
    await h.flushMicrotasks();
    assert.equal(h.document.documentElement.dataset.gddmEnabled, '0', 'Fallback watcher must flip Docs to light without page refresh');
    assert.equal(h.store.enabled, false, 'Fallback watcher must sync storage enabled state');

    // Backgrounding tab pauses timer
    h.document.visibilityState = 'hidden';
    h.docTarget.dispatchEvent({ type: 'visibilitychange' });
    assert.equal(h.activeIntervalCount(), 0, 'Hidden tab must clear auto-mode timer');

    // Returning to visible tab immediately syncs and restarts timer
    h.setSystemDarkSilent(true);
    h.document.visibilityState = 'visible';
    h.docTarget.dispatchEvent({ type: 'visibilitychange' });
    await h.flushMicrotasks();
    assert.equal(h.document.documentElement.dataset.gddmEnabled, '1', 'Returning to visible tab must re-sync dark theme');
    assert.equal(h.activeIntervalCount(), 1, 'Visible auto tab must re-arm watcher');

    // Switching out of auto mode clears timer completely
    await h.chromeBridge.storage.local.set({ mode: 'on', enabled: true });
    await h.flushMicrotasks();
    assert.equal(h.activeIntervalCount(), 0, 'Non-auto mode must keep zero active timers');
  });
});
