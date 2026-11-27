(function () {
  'use strict';

  const DEFAULT_ENABLED = true;
  const DEFAULT_PRESET = 'charcoal';
  const VALID_PRESETS = new Set(['charcoal', 'slate', 'midnight']);

  function normalizePreset(value) {
    return typeof value === 'string' && VALID_PRESETS.has(value) ? value : DEFAULT_PRESET;
  }

  function applyDomState(enabled, preset) {
    const root = document.documentElement;
    if (!root) {
      return;
    }
    root.dataset.gddmEnabled = enabled ? '1' : '0';
    root.dataset.gddmPreset = normalizePreset(preset);
  }

  if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) {
    return;
  }

  chrome.storage.local.get(
    { enabled: DEFAULT_ENABLED, preset: DEFAULT_PRESET },
    function (items) {
      if (chrome.runtime && chrome.runtime.lastError) {
        applyDomState(DEFAULT_ENABLED, DEFAULT_PRESET);
        return;
      }
      applyDomState(Boolean(items.enabled), items.preset);
    }
  );

  chrome.storage.onChanged.addListener(function (changes, areaName) {
    if (areaName !== 'local') {
      return;
    }
    const root = document.documentElement;
    if (!root) {
      return;
    }
    if (changes.enabled) {
      root.dataset.gddmEnabled = Boolean(changes.enabled.newValue) ? '1' : '0';
    }
    if (changes.preset) {
      root.dataset.gddmPreset = normalizePreset(changes.preset.newValue);
    }
  });
})();
