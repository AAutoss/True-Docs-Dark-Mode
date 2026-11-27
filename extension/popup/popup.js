'use strict';

(function () {
  const DEFAULT_ENABLED = true;
  const DEFAULT_PRESET = 'charcoal';
  const VALID_PRESETS = new Set(['charcoal', 'slate', 'midnight']);

  const popupRoot = document.getElementById('popup-root');
  const toggleSwitch = document.getElementById('toggle-switch');
  const statusLabel = document.getElementById('status-label');
  const presetButtons = Array.from(document.querySelectorAll('.preset-card[data-preset]'));

  let currentState = {
    enabled: DEFAULT_ENABLED,
    preset: DEFAULT_PRESET,
  };

  function normalizePreset(value) {
    return typeof value === 'string' && VALID_PRESETS.has(value) ? value : DEFAULT_PRESET;
  }

  function render(state) {
    const enabled = Boolean(state.enabled);
    const preset = normalizePreset(state.preset);
    currentState = { enabled, preset };

    popupRoot.dataset.enabled = enabled ? 'true' : 'false';
    toggleSwitch.setAttribute('aria-checked', enabled ? 'true' : 'false');
    statusLabel.textContent = enabled ? 'ON' : 'OFF';

    for (const button of presetButtons) {
      const isSelected = button.dataset.preset === preset;
      button.setAttribute('aria-checked', isSelected ? 'true' : 'false');
    }
  }

  function loadInitialState() {
    if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) {
      render(currentState);
      return;
    }

    chrome.storage.local.get(
      { enabled: DEFAULT_ENABLED, preset: DEFAULT_PRESET },
      function (items) {
        render({
          enabled: Boolean(items.enabled),
          preset: normalizePreset(items.preset),
        });
      }
    );
  }

  toggleSwitch.addEventListener('click', function () {
    const nextEnabled = !currentState.enabled;
    render({ enabled: nextEnabled, preset: currentState.preset });
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.set({ enabled: nextEnabled });
    }
  });

  for (const button of presetButtons) {
    button.addEventListener('click', function () {
      const nextPreset = normalizePreset(button.dataset.preset);
      if (!VALID_PRESETS.has(nextPreset)) {
        return;
      }
      render({ enabled: currentState.enabled, preset: nextPreset });
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.set({ preset: nextPreset });
      }
    });
  }

  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener(function (changes, areaName) {
      if (areaName !== 'local') {
        return;
      }
      const nextEnabled = changes.enabled ? Boolean(changes.enabled.newValue) : currentState.enabled;
      const nextPreset = changes.preset ? normalizePreset(changes.preset.newValue) : currentState.preset;
      render({ enabled: nextEnabled, preset: nextPreset });
    });
  }

  loadInitialState();
})();
