(function () {
  'use strict';

  const MAX_CACHE = 512;

  const PRESETS = Object.freeze({
    charcoal: Object.freeze({ workspace: '#131417', page: '#1e1f22', elevated: '#25272c', popup: '#2b2d33', hover: '#32353d', border: '#3a3e47', primaryText: '#e6e8ec', secondaryText: '#9aa0a6', accent: '#8ab4f8' }),
    slate: Object.freeze({ workspace: '#0f141b', page: '#181e27', elevated: '#1f2733', popup: '#26303f', hover: '#2d394b', border: '#364459', primaryText: '#e4eaf2', secondaryText: '#96a3b6', accent: '#7cb3ff' }),
    midnight: Object.freeze({ workspace: '#0a0b0d', page: '#131418', elevated: '#1b1d23', popup: '#22252d', hover: '#2a2e38', border: '#323744', primaryText: '#eceef2', secondaryText: '#989ea8', accent: '#8ab4f8' }),
    oled: Object.freeze({ workspace: '#000000', page: '#000000', elevated: '#101114', popup: '#181a1f', hover: '#23262e', border: '#262933', primaryText: '#eef0f4', secondaryText: '#989ea8', accent: '#8ab4f8' })
  });

  // All 148 standard W3C CSS named colors packed for lazy zero-startup-heap parsing (+ transparent)
  const NAMED_DATA = 'aliceblue:f0f8ff|antiquewhite:faebd7|aqua:00ffff|aquamarine:7fffd4|azure:f0ffff|beige:f5f5dc|bisque:ffe4c4|black:000000|blanchedalmond:ffebcd|blue:0000ff|blueviolet:8a2be2|brown:a52a2a|burlywood:deb887|cadetblue:5f9ea0|chartreuse:7fff00|chocolate:d2691e|coral:ff7f50|cornflowerblue:6495ed|cornsilk:fff8dc|crimson:dc143c|cyan:00ffff|darkblue:00008b|darkcyan:008b8b|darkgoldenrod:b8860b|darkgray:a9a9a9|darkgreen:006400|darkgrey:a9a9a9|darkkhaki:bdb76b|darkmagenta:8b008b|darkolivegreen:556b2f|darkorange:ff8c00|darkorchid:9932cc|darkred:8b0000|darksalmon:e9967a|darkseagreen:8fbc8f|darkslateblue:483d8b|darkslategray:2f4f4f|darkslategrey:2f4f4f|darkturquoise:00ced1|darkviolet:9400d3|deeppink:ff1493|deepskyblue:00bfff|dimgray:696969|dimgrey:696969|dodgerblue:1e90ff|firebrick:b22222|floralwhite:fffaf0|forestgreen:228b22|fuchsia:ff00ff|gainsboro:dcdcdc|ghostwhite:f8f8ff|gold:ffd700|goldenrod:daa520|gray:808080|green:008000|greenyellow:adff2f|grey:808080|honeydew:f0fff0|hotpink:ff69b4|indianred:cd5c5c|indigo:4b0082|ivory:fffff0|khaki:f0e68c|lavender:e6e6fa|lavenderblush:fff0f5|lawngreen:7cfc00|lemonchiffon:fffacd|lightblue:add8e6|lightcoral:f08080|lightcyan:e0ffff|lightgoldenrodyellow:fafad2|lightgray:d3d3d3|lightgreen:90ee90|lightgrey:d3d3d3|lightpink:ffb6c1|lightsalmon:ffa07a|lightseagreen:20b2aa|lightskyblue:87cefa|lightslategray:778899|lightslategrey:778899|lightsteelblue:b0c4de|lightyellow:ffffe0|lime:00ff00|limegreen:32cd32|linen:faf0e6|magenta:ff00ff|maroon:800000|mediumaquamarine:66cdaa|mediumblue:0000cd|mediumorchid:ba55d3|mediumpurple:9370db|mediumseagreen:3cb371|mediumslateblue:7b68ee|mediumspringgreen:00fa9a|mediumturquoise:48d1cc|mediumvioletred:c71585|midnightblue:191970|mintcream:f5fffa|mistyrose:ffe4e1|moccasin:ffe4b5|navajowhite:ffdead|navy:000080|oldlace:fdf5e6|olive:808000|olivedrab:6b8e23|orange:ffa500|orangered:ff4500|orchid:da70d6|palegoldenrod:eee8aa|palegreen:98fb98|paleturquoise:afeeee|palevioletred:db7093|papayawhip:ffefd5|peachpuff:ffdab9|peru:cd853f|pink:ffc0cb|plum:dda0dd|powderblue:b0e0e6|purple:800080|rebeccapurple:663399|red:ff0000|rosybrown:bc8f8f|royalblue:4169e1|saddlebrown:8b4513|salmon:fa8072|sandybrown:f4a460|seagreen:2e8b57|seashell:fff5ee|sienna:a0522d|silver:c0c0c0|skyblue:87ceeb|slateblue:6a5acd|slategray:708090|slategrey:708090|snow:fffafa|springgreen:00ff7f|steelblue:4682b4|tan:d2b48c|teal:008080|thistle:d8bfd8|tomato:ff6347|turquoise:40e0d0|violet:ee82ee|wheat:f5deb3|white:ffffff|whitesmoke:f5f5f5|yellow:ffff00|yellowgreen:9acd32';

  let namedColors = null;
  function getNamedColor(lower) {
    if (lower === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
    if (!namedColors) {
      namedColors = Object.create(null);
      const entries = NAMED_DATA.split('|');
      for (let i = 0; i < entries.length; i++) {
        const idx = entries[i].indexOf(':');
        namedColors[entries[i].slice(0, idx)] = parseInt(entries[i].slice(idx + 1), 16);
      }
    }
    const v = namedColors[lower];
    return v !== undefined ? { r: (v >> 16) & 255, g: (v >> 8) & 255, b: v & 255, a: 1 } : null;
  }

  const SRGB_LUT = new Float64Array(256);
  for (let i = 0; i < 256; i++) {
    const c = i / 255;
    SRGB_LUT[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }

  const HEX_RE = /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
  const FUNC_RE = /^(rgba?|hsla?)\(\s*(.+?)\s*\)$/i;
  const NUM_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;
  const PCT_RE = /^([+-]?(?:\d+\.?\d*|\.\d+))%$/;
  const HUE_RE = /^([+-]?(?:\d+\.?\d*|\.\d+))(deg|rad|grad|turn)?$/i;
  const transformCache = new Map();

  const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);

  function parseAlpha(token) {
    if (token === undefined) return 1;
    const t = token.trim(), pct = PCT_RE.exec(t);
    if (pct) return clamp(parseFloat(pct[1]) / 100, 0, 1);
    return NUM_RE.test(t) ? clamp(parseFloat(t), 0, 1) : null;
  }

  function parseRgbChannel(token) {
    const t = token.trim(), pct = PCT_RE.exec(t);
    if (pct) return Math.round(clamp((parseFloat(pct[1]) / 100) * 255, 0, 255));
    return NUM_RE.test(t) ? Math.round(clamp(parseFloat(t), 0, 255)) : null;
  }

  function parseHue(token) {
    const m = HUE_RE.exec(token.trim());
    if (!m) return null;
    const val = parseFloat(m[1]), u = (m[2] || 'deg').toLowerCase();
    const deg = u === 'deg' ? val : u === 'rad' ? (val * 180) / Math.PI : u === 'grad' ? val * 0.9 : val * 360;
    return ((deg % 360) + 360) % 360;
  }

  function parsePctOrNum100(token) {
    const t = token.trim(), pct = PCT_RE.exec(t);
    if (pct) return clamp(parseFloat(pct[1]) / 100, 0, 1);
    return NUM_RE.test(t) ? clamp(parseFloat(t) / 100, 0, 1) : null;
  }

  function splitFuncArgs(body) {
    if (body.indexOf(',') !== -1) {
      if (body.indexOf('/') !== -1) return null;
      const parts = body.split(',').map((s) => s.trim());
      return (parts.length !== 3 && parts.length !== 4) || parts.some((p) => !p) ? null : { channels: parts.slice(0, 3), alpha: parts[3] };
    }
    const slashParts = body.split('/');
    if (slashParts.length > 2) return null;
    const channels = slashParts[0].trim().split(/\s+/);
    if (channels.length !== 3 || !channels[0]) return null;
    const alpha = slashParts.length === 2 ? slashParts[1].trim() : undefined;
    return alpha === '' ? null : { channels, alpha };
  }

  function hslToRgb(h, s, l) {
    const c = (1 - Math.abs(2 * l - 1)) * s, hp = h / 60, x = c * (1 - Math.abs((hp % 2) - 1)), m = l - c / 2;
    let r1 = 0, g1 = 0, b1 = 0;
    if (hp < 1) { r1 = c; g1 = x; } else if (hp < 2) { r1 = x; g1 = c; } else if (hp < 3) { g1 = c; b1 = x; }
    else if (hp < 4) { g1 = x; b1 = c; } else if (hp < 5) { r1 = x; b1 = c; } else { r1 = c; b1 = x; }
    return { r: Math.round(clamp((r1 + m) * 255, 0, 255)), g: Math.round(clamp((g1 + m) * 255, 0, 255)), b: Math.round(clamp((b1 + m) * 255, 0, 255)) };
  }

  function rgbToHsl(r, g, b) {
    const rn = r / 255, gn = g / 255, bn = b / 255, max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn), d = max - min, l = (max + min) / 2;
    if (d === 0) return { h: 0, s: 0, l };
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    const h = max === rn ? (gn - bn) / d + (gn < bn ? 6 : 0) : max === gn ? (bn - rn) / d + 2 : (rn - gn) / d + 4;
    return { h: (h * 60 + 360) % 360, s, l };
  }

  function parseColor(raw) {
    if (typeof raw !== 'string') return null;
    const str = raw.trim();
    if (!str) return null;

    if (str.charCodeAt(0) === 35) {
      const m = HEX_RE.exec(str);
      if (!m) return null;
      const h = m[1];
      if (h.length === 3 || h.length === 4) {
        return { r: parseInt(h[0] + h[0], 16), g: parseInt(h[1] + h[1], 16), b: parseInt(h[2] + h[2], 16), a: h.length === 4 ? parseInt(h[3] + h[3], 16) / 255 : 1 };
      }
      return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1 };
    }

    if (str.indexOf('(') !== -1) {
      const m = FUNC_RE.exec(str);
      if (!m) return null;
      const fn = m[1].toLowerCase(), args = splitFuncArgs(m[2]);
      if (!args) return null;
      const a = parseAlpha(args.alpha);
      if (a === null) return null;
      if (fn === 'rgb' || fn === 'rgba') {
        const r = parseRgbChannel(args.channels[0]), g = parseRgbChannel(args.channels[1]), b = parseRgbChannel(args.channels[2]);
        return r === null || g === null || b === null ? null : { r, g, b, a };
      }
      const h = parseHue(args.channels[0]), s = parsePctOrNum100(args.channels[1]), l = parsePctOrNum100(args.channels[2]);
      if (h === null || s === null || l === null) return null;
      const rgb = hslToRgb(h, s, l);
      return { r: rgb.r, g: rgb.g, b: rgb.b, a };
    }

    return getNamedColor(str.toLowerCase());
  }

  function toLinear(ch) {
    if (ch >= 0 && ch <= 255 && (ch | 0) === ch) return SRGB_LUT[ch];
    const c = clamp(ch / 255, 0, 1);
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }

  function relativeLuminance(color) {
    const rgb = typeof color === 'string' ? parseColor(color) : color;
    return rgb ? 0.2126 * toLinear(rgb.r) + 0.7152 * toLinear(rgb.g) + 0.0722 * toLinear(rgb.b) : 0;
  }

  function contrastRatio(c1, c2) {
    const y1 = relativeLuminance(c1), y2 = relativeLuminance(c2);
    return ((y1 > y2 ? y1 : y2) + 0.05) / ((y1 > y2 ? y2 : y1) + 0.05);
  }

  const toHex2 = (n) => { const v = clamp(Math.round(n), 0, 255); return (v < 16 ? '0' : '') + v.toString(16); };

  function formatColor(r, g, b, a) {
    const rr = clamp(Math.round(r), 0, 255), gg = clamp(Math.round(g), 0, 255), bb = clamp(Math.round(b), 0, 255);
    return a >= 0.9999 ? '#' + toHex2(rr) + toHex2(gg) + toHex2(bb) : 'rgba(' + rr + ', ' + gg + ', ' + bb + ', ' + Math.round(clamp(a, 0, 1) * 10000) / 10000 + ')';
  }

  function lerpRgb(c1, c2, t) {
    const k = clamp(t, 0, 1);
    return { r: Math.round(c1.r + (c2.r - c1.r) * k), g: Math.round(c1.g + (c2.g - c1.g) * k), b: Math.round(c1.b + (c2.b - c1.b) * k) };
  }

  const PRESET_RGB = {};
  for (const name of Object.keys(PRESETS)) {
    const p = PRESETS[name];
    PRESET_RGB[name] = { page: parseColor(p.page), elevated: parseColor(p.elevated), primaryText: parseColor(p.primaryText) };
  }

  const RGB_LIGHT_WHITE = { r: 238, g: 240, b: 244 }, RGB_MID_HIGH = { r: 196, g: 200, b: 208 }, RGB_MID_MED = { r: 154, g: 160, b: 166 }, RGB_MID_LOW = { r: 122, g: 128, b: 138 };
  const RGB_WM_HIGH = { r: 98, g: 104, b: 115 }, RGB_WM_LOW = { r: 79, g: 84, b: 95 }, RGB_OBSIDIAN = { r: 16, g: 17, b: 20 };
  const RGB_THIN_RULE = { r: 166, g: 172, b: 184 }, RGB_STROKE = { r: 196, g: 201, b: 212 }, RGB_RULE_LIGHT = { r: 72, g: 77, b: 87 };
  const RGB_ELEV_CAP = { r: 66, g: 72, b: 84 }, RGB_SURF_DARK = { r: 34, g: 37, b: 43 }, RGB_SURF_LIGHT = { r: 56, g: 60, b: 70 };
  const RGB_OV_SLATE = { r: 148, g: 174, b: 214 }, RGB_OV_HIGHLIGHT = { r: 138, g: 180, b: 248 };

  const isNeutralRgb = (p, hsl) => Math.max(p.r, p.g, p.b) - Math.min(p.r, p.g, p.b) <= 11 || hsl.s < 0.12;

  function binarySearchLightness(h, s, lo, hi, targetContrast, fixedRgb, isTextFg) {
    let best = hslToRgb(h, s, isTextFg ? hi : lo);
    for (let i = 0; i < 16; i++) {
      const mid = (lo + hi) * 0.5, cand = hslToRgb(h, s, mid);
      const ok = isTextFg ? contrastRatio(cand, fixedRgb) >= targetContrast : contrastRatio(fixedRgb, cand) >= targetContrast;
      if (ok) { best = cand; if (isTextFg) hi = mid; else lo = mid; } else if (isTextFg) lo = mid; else hi = mid;
    }
    return best;
  }

  function transformTextColor(parsed, presetRgb) {
    const y = relativeLuminance(parsed), hsl = rgbToHsl(parsed.r, parsed.g, parsed.b);
    if (isNeutralRgb(parsed, hsl)) {
      if (y < 0.04) return presetRgb.primaryText;
      if (y < 0.45) return y <= 0.184 ? lerpRgb(RGB_MID_HIGH, RGB_MID_MED, (y - 0.04) / 0.144) : lerpRgb(RGB_MID_MED, RGB_MID_LOW, (y - 0.184) / 0.266);
      return y <= 0.84 ? lerpRgb(RGB_WM_HIGH, RGB_WM_LOW, (y - 0.45) / 0.39) : RGB_LIGHT_WHITE;
    }
    return binarySearchLightness(hsl.h, Math.min(hsl.s, 0.78), 0.28, 0.92, clamp(6.8 - y * 1.4, 5.5, 7.5), presetRgb.page, true);
  }

  function transformSurfaceColor(parsed, presetRgb) {
    const y = relativeLuminance(parsed), hsl = rgbToHsl(parsed.r, parsed.g, parsed.b);
    if (isNeutralRgb(parsed, hsl)) {
      if (y >= 0.97) return presetRgb.page;
      if (y >= 0.45) {
        const elevChroma = Math.max(presetRgb.elevated.r, presetRgb.elevated.g, presetRgb.elevated.b) - Math.min(presetRgb.elevated.r, presetRgb.elevated.g, presetRgb.elevated.b);
        return lerpRgb(elevChroma > 14 ? { r: 34, g: 39, b: 48 } : presetRgb.elevated, elevChroma > 14 ? { r: 62, g: 68, b: 78 } : RGB_ELEV_CAP, (0.97 - y) / 0.52);
      }
      return y < 0.03 ? RGB_OBSIDIAN : lerpRgb(RGB_SURF_DARK, RGB_SURF_LIGHT, (y - 0.03) / 0.42);
    }
    const targetS = Math.min(hsl.s, 0.62);
    if (hsl.h >= 195 && hsl.h <= 235 && y > 0.50 && hsl.s >= 0.15) {
      const selS = clamp(hsl.s, 0.42, 0.68), selCand = hslToRgb(hsl.h, selS, 0.27);
      return contrastRatio(presetRgb.primaryText, selCand) >= 7.0 ? selCand : binarySearchLightness(hsl.h, selS, 0.14, 0.27, 7.0, presetRgb.primaryText, false);
    }
    if (y > 0.25) {
      const desiredL = clamp(0.28 - (y - 0.25) * 0.08, 0.20, 0.28), initial = hslToRgb(hsl.h, targetS, desiredL);
      return contrastRatio(presetRgb.primaryText, initial) >= 7.2 ? initial : binarySearchLightness(hsl.h, targetS, 0.10, desiredL, 7.2, presetRgb.primaryText, false);
    }
    const clampedL = clamp(hsl.l, 0.18, 0.28), cand = hslToRgb(hsl.h, targetS, clampedL);
    return contrastRatio(presetRgb.primaryText, cand) >= 7.0 ? cand : binarySearchLightness(hsl.h, targetS, 0.10, clampedL, 7.0, presetRgb.primaryText, false);
  }

  function transformRuleOrStroke(parsed, role, presetRgb) {
    const y = relativeLuminance(parsed), hsl = rgbToHsl(parsed.r, parsed.g, parsed.b);
    const darkInk = role === 'thin-rule' ? RGB_THIN_RULE : RGB_STROKE;
    if (isNeutralRgb(parsed, hsl)) return y < 0.08 ? darkInk : y > 0.50 ? RGB_RULE_LIGHT : lerpRgb(darkInk, RGB_RULE_LIGHT, (y - 0.08) / 0.42);
    return binarySearchLightness(hsl.h, Math.min(hsl.s, 0.80), 0.34, 0.90, 5.6, presetRgb.page, true);
  }

  function transformOverlayColor(parsed) {
    const y = relativeLuminance(parsed), hsl = rgbToHsl(parsed.r, parsed.g, parsed.b);
    if (isNeutralRgb(parsed, hsl)) {
      return y < 0.20
        ? { rgb: RGB_OV_SLATE, a: clamp(Math.max(parsed.a, 0.28), 0.28, 0.44) }
        : { rgb: RGB_OV_HIGHLIGHT, a: clamp(parsed.a, 0.28, 0.40) };
    }
    return { rgb: hslToRgb(hsl.h, clamp(hsl.s, 0.55, 0.80), 0.62), a: clamp(parsed.a, 0.30, 0.44) };
  }

  function transformColor(rawColor, role, presetName) {
    if (typeof rawColor !== 'string') return rawColor;
    const validPreset = Object.prototype.hasOwnProperty.call(PRESETS, presetName) ? presetName : 'charcoal';
    const validRole = role === 'text' || role === 'surface' || role === 'thin-rule' || role === 'stroke' || role === 'glyph-shape' || role === 'overlay' ? role : 'surface';
    const cacheKey = validPreset + '|' + validRole + '|' + rawColor;
    const cached = transformCache.get(cacheKey);
    if (cached !== undefined) return cached;

    const parsed = parseColor(rawColor);
    if (!parsed) return rawColor;

    let result;
    if (parsed.a === 0) {
      result = rawColor;
    } else {
      const presetRgb = PRESET_RGB[validPreset];
      let outRgb, outAlpha = parsed.a;
      if (validRole === 'overlay') { const r = transformOverlayColor(parsed); outRgb = r.rgb; outAlpha = r.a; }
      else if (validRole === 'text' || validRole === 'glyph-shape') outRgb = transformTextColor(parsed, presetRgb);
      else if (validRole === 'thin-rule' || validRole === 'stroke') outRgb = transformRuleOrStroke(parsed, validRole, presetRgb);
      else outRgb = transformSurfaceColor(parsed, presetRgb);
      result = formatColor(outRgb.r, outRgb.g, outRgb.b, outAlpha);
    }

    if (transformCache.size >= MAX_CACHE) transformCache.delete(transformCache.keys().next().value);
    transformCache.set(cacheKey, result);
    return result;
  }

  function clearCache() { transformCache.clear(); }

  const api = Object.freeze({ PRESETS, parseColor, transformColor, relativeLuminance, contrastRatio, clearCache });
  if (typeof module === 'object' && module && typeof module.exports === 'object') module.exports = api;
  else globalThis[Symbol.for('gddm.colorEngine.v1')] = api;
})();
