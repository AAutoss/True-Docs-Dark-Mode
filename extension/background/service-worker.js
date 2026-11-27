'use strict';

const DEFAULT_ENABLED = true;
const DEFAULT_PRESET = 'charcoal';
const VALID_PRESETS = new Set(['charcoal', 'slate', 'midnight']);
const TOGGLE_COMMAND = 'toggle-dark-mode';
const BADGE_BG = '#474c57';
const BADGE_FG = '#e6e8ec';

async function syncBadge(enabled) {
  const isEnabled = Boolean(enabled);
  await chrome.action.setBadgeText({ text: isEnabled ? '' : 'OFF' });
  if (!isEnabled) {
    await chrome.action.setBadgeBackgroundColor({ color: BADGE_BG });
    if (typeof chrome.action.setBadgeTextColor === 'function') {
      await chrome.action.setBadgeTextColor({ color: BADGE_FG });
    }
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  const stored = await chrome.storage.local.get(['enabled', 'preset']);
  const updates = {};

  if (typeof stored.enabled !== 'boolean') {
    updates.enabled = DEFAULT_ENABLED;
  }
  if (typeof stored.preset !== 'string' || !VALID_PRESETS.has(stored.preset)) {
    updates.preset = DEFAULT_PRESET;
  }

  if (Object.keys(updates).length > 0) {
    await chrome.storage.local.set(updates);
  }

  const effectiveEnabled = typeof stored.enabled === 'boolean' ? stored.enabled : DEFAULT_ENABLED;
  await syncBadge(effectiveEnabled);
});

chrome.runtime.onStartup.addListener(async () => {
  const { enabled } = await chrome.storage.local.get({ enabled: DEFAULT_ENABLED });
  await syncBadge(enabled);
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== TOGGLE_COMMAND) {
    return;
  }
  const { enabled } = await chrome.storage.local.get({ enabled: DEFAULT_ENABLED });
  const nextEnabled = !Boolean(enabled);
  await chrome.storage.local.set({ enabled: nextEnabled });
  await syncBadge(nextEnabled);
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'local' || !changes.enabled) {
    return;
  }
  syncBadge(changes.enabled.newValue);
});
