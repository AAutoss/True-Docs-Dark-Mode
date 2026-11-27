(function () {
  'use strict';

  const MAX_CACHE = 4096;

  const PRESETS = Object.freeze({
    charcoal: Object.freeze({
      workspace: '#131417',
      page: '#1e1f22',
      elevated: '#25272c',
      popup: '#2b2d33',
      hover: '#32353d',
      border: '#3a3e47',
      primaryText: '#e6e8ec',
      secondaryText: '#9aa0a6',
      accent: '#8ab4f8'
    }),
    slate: Object.freeze({
      workspace: '#0f141b',
      page: '#181e27',
      elevated: '#1f2733',
      popup: '#26303f',
      hover: '#2d394b',
      border: '#364459',
      primaryText: '#e4eaf2',
      secondaryText: '#96a3b6',
      accent: '#7cb3ff'
    }),
    midnight: Object.freeze({
      workspace: '#0a0b0d',
      page: '#131418',
      elevated: '#1b1d23',
      popup: '#22252d',
      hover: '#2a2e38',
      border: '#323744',
      primaryText: '#eceef2',
      secondaryText: '#989ea8',
      accent: '#8ab4f8'
    })
  });

  // All 148 standard W3C CSS named colors + transparent
  const NAMED_COLORS = Object.freeze({
    transparent: [0, 0, 0, 0],
    aliceblue: [240, 248, 255, 1],
    antiquewhite: [250, 235, 215, 1],
    aqua: [0, 255, 255, 1],
    aquamarine: [127, 255, 212, 1],
    azure: [240, 255, 255, 1],
    beige: [245, 245, 220, 1],
    bisque: [255, 228, 196, 1],
    black: [0, 0, 0, 1],
    blanchedalmond: [255, 235, 205, 1],
    blue: [0, 0, 255, 1],
    blueviolet: [138, 43, 226, 1],
    brown: [165, 42, 42, 1],
    burlywood: [222, 184, 135, 1],
    cadetblue: [95, 158, 160, 1],
    chartreuse: [127, 255, 0, 1],
    chocolate: [210, 105, 30, 1],
    coral: [255, 127, 80, 1],
    cornflowerblue: [100, 149, 237, 1],
    cornsilk: [255, 248, 220, 1],
    crimson: [220, 20, 60, 1],
    cyan: [0, 255, 255, 1],
    darkblue: [0, 0, 139, 1],
    darkcyan: [0, 139, 139, 1],
    darkgoldenrod: [184, 134, 11, 1],
    darkgray: [169, 169, 169, 1],
    darkgreen: [0, 100, 0, 1],
    darkgrey: [169, 169, 169, 1],
    darkkhaki: [189, 183, 107, 1],
    darkmagenta: [139, 0, 139, 1],
    darkolivegreen: [85, 107, 47, 1],
    darkorange: [255, 140, 0, 1],
    darkorchid: [153, 50, 204, 1],
    darkred: [139, 0, 0, 1],
    darksalmon: [233, 150, 122, 1],
    darkseagreen: [143, 188, 143, 1],
    darkslateblue: [72, 61, 139, 1],
    darkslategray: [47, 79, 79, 1],
    darkslategrey: [47, 79, 79, 1],
    darkturquoise: [0, 206, 209, 1],
    darkviolet: [148, 0, 211, 1],
    deeppink: [255, 20, 147, 1],
    deepskyblue: [0, 191, 255, 1],
    dimgray: [105, 105, 105, 1],
    dimgrey: [105, 105, 105, 1],
    dodgerblue: [30, 144, 255, 1],
    firebrick: [178, 34, 34, 1],
    floralwhite: [255, 250, 240, 1],
    forestgreen: [34, 139, 34, 1],
    fuchsia: [255, 0, 255, 1],
    gainsboro: [220, 220, 220, 1],
    ghostwhite: [248, 248, 255, 1],
    gold: [255, 215, 0, 1],
    goldenrod: [218, 165, 32, 1],
    gray: [128, 128, 128, 1],
    green: [0, 128, 0, 1],
    greenyellow: [173, 255, 47, 1],
    grey: [128, 128, 128, 1],
    honeydew: [240, 255, 240, 1],
    hotpink: [255, 105, 180, 1],
    indianred: [205, 92, 92, 1],
    indigo: [75, 0, 130, 1],
    ivory: [255, 255, 240, 1],
    khaki: [240, 230, 140, 1],
    lavender: [230, 230, 250, 1],
    lavenderblush: [255, 240, 245, 1],
    lawngreen: [124, 252, 0, 1],
    lemonchiffon: [255, 250, 205, 1],
    lightblue: [173, 216, 230, 1],
    lightcoral: [240, 128, 128, 1],
    lightcyan: [224, 255, 255, 1],
    lightgoldenrodyellow: [250, 250, 210, 1],
    lightgray: [211, 211, 211, 1],
    lightgreen: [144, 238, 144, 1],
    lightgrey: [211, 211, 211, 1],
    lightpink: [255, 182, 193, 1],
    lightsalmon: [255, 160, 122, 1],
    lightseagreen: [32, 178, 170, 1],
    lightskyblue: [135, 206, 250, 1],
    lightslategray: [119, 136, 153, 1],
    lightslategrey: [119, 136, 153, 1],
    lightsteelblue: [176, 196, 222, 1],
    lightyellow: [255, 255, 224, 1],
    lime: [0, 255, 0, 1],
    limegreen: [50, 205, 50, 1],
    linen: [250, 240, 230, 1],
    magenta: [255, 0, 255, 1],
    maroon: [128, 0, 0, 1],
    mediumaquamarine: [102, 205, 170, 1],
    mediumblue: [0, 0, 205, 1],
    mediumorchid: [186, 85, 211, 1],
    mediumpurple: [147, 112, 219, 1],
    mediumseagreen: [60, 179, 113, 1],
    mediumslateblue: [123, 104, 238, 1],
    mediumspringgreen: [0, 250, 154, 1],
    mediumturquoise: [72, 209, 204, 1],
    mediumvioletred: [199, 21, 133, 1],
    midnightblue: [25, 25, 112, 1],
    mintcream: [245, 255, 250, 1],
    mistyrose: [255, 228, 225, 1],
    moccasin: [255, 228, 181, 1],
    navajowhite: [255, 222, 173, 1],
    navy: [0, 0, 128, 1],
    oldlace: [253, 245, 230, 1],
    olive: [128, 128, 0, 1],
    olivedrab: [107, 142, 35, 1],
    orange: [255, 165, 0, 1],
    orangered: [255, 69, 0, 1],
    orchid: [218, 112, 214, 1],
    palegoldenrod: [238, 232, 170, 1],
    palegreen: [152, 251, 152, 1],
    paleturquoise: [175, 238, 238, 1],
    palevioletred: [219, 112, 147, 1],
    papayawhip: [255, 239, 213, 1],
    peachpuff: [255, 218, 185, 1],
    peru: [205, 133, 63, 1],
    pink: [255, 192, 203, 1],
    plum: [221, 160, 221, 1],
    powderblue: [176, 224, 230, 1],
    purple: [128, 0, 128, 1],
    rebeccapurple: [102, 51, 153, 1],
    red: [255, 0, 0, 1],
    rosybrown: [188, 143, 143, 1],
    royalblue: [65, 105, 225, 1],
    saddlebrown: [139, 69, 19, 1],
    salmon: [250, 128, 114, 1],
    sandybrown: [244, 164, 96, 1],
    seagreen: [46, 139, 87, 1],
    seashell: [255, 245, 238, 1],
    sienna: [160, 82, 45, 1],
    silver: [192, 192, 192, 1],
    skyblue: [135, 206, 235, 1],
    slateblue: [106, 90, 205, 1],
    slategray: [112, 128, 144, 1],
    slategrey: [112, 128, 144, 1],
    snow: [255, 250, 250, 1],
    springgreen: [0, 255, 127, 1],
    steelblue: [70, 130, 180, 1],
    tan: [210, 180, 140, 1],
    teal: [0, 128, 128, 1],
    thistle: [216, 191, 216, 1],
    tomato: [255, 99, 71, 1],
    turquoise: [64, 224, 208, 1],
    violet: [238, 130, 238, 1],
    wheat: [245, 222, 179, 1],
    white: [255, 255, 255, 1],
    whitesmoke: [245, 245, 245, 1],
    yellow: [255, 255, 0, 1],
    yellowgreen: [154, 205, 50, 1]
  });

  const HEX_RE = /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
  const FUNC_RE = /^(rgba?|hsla?)\(\s*(.+?)\s*\)$/i;
  const NUM_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;
  const PCT_RE = /^([+-]?(?:\d+\.?\d*|\.\d+))%$/;
  const HUE_RE = /^([+-]?(?:\d+\.?\d*|\.\d+))(deg|rad|grad|turn)?$/i;

  const transformCache = new Map();

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function parseAlpha(token) {
    if (token === undefined) return 1;
    const t = token.trim();
    const pct = PCT_RE.exec(t);
    if (pct) return clamp(parseFloat(pct[1]) / 100, 0, 1);
    if (NUM_RE.test(t)) return clamp(parseFloat(t), 0, 1);
    return null;
  }

  function parseRgbChannel(token) {
    const t = token.trim();
    const pct = PCT_RE.exec(t);
    if (pct) return Math.round(clamp((parseFloat(pct[1]) / 100) * 255, 0, 255));
    if (NUM_RE.test(t)) return Math.round(clamp(parseFloat(t), 0, 255));
    return null;
  }

  function parseHue(token) {
    const t = token.trim();
    const m = HUE_RE.exec(t);
    if (!m) return null;
    const val = parseFloat(m[1]);
    const unit = (m[2] || 'deg').toLowerCase();
    let deg;
    if (unit === 'deg') deg = val;
    else if (unit === 'rad') deg = (val * 180) / Math.PI;
    else if (unit === 'grad') deg = val * 0.9;
    else if (unit === 'turn') deg = val * 360;
    else return null;
    return ((deg % 360) + 360) % 360;
  }

  function parsePctOrNum100(token) {
    const t = token.trim();
    const pct = PCT_RE.exec(t);
    if (pct) return clamp(parseFloat(pct[1]) / 100, 0, 1);
    if (NUM_RE.test(t)) return clamp(parseFloat(t) / 100, 0, 1);
    return null;
  }

  function splitFuncArgs(body) {
    if (body.indexOf(',') !== -1) {
      if (body.indexOf('/') !== -1) return null;
      const parts = body.split(',').map((s) => s.trim());
      if (parts.length !== 3 && parts.length !== 4) return null;
      if (parts.some((p) => p.length === 0)) return null;
      return { channels: parts.slice(0, 3), alpha: parts[3] };
    }
    const slashParts = body.split('/');
    if (slashParts.length > 2) return null;
    const channels = slashParts[0].trim().split(/\s+/);
    if (channels.length !== 3 || channels[0] === '') return null;
    const alpha = slashParts.length === 2 ? slashParts[1].trim() : undefined;
    if (alpha !== undefined && alpha === '') return null;
    return { channels, alpha };
  }

  function hslToRgb(h, s, l) {
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const hp = h / 60;
    const x = c * (1 - Math.abs((hp % 2) - 1));
    let r1 = 0;
    let g1 = 0;
    let b1 = 0;
    if (hp >= 0 && hp < 1) { r1 = c; g1 = x; }
    else if (hp < 2) { r1 = x; g1 = c; }
    else if (hp < 3) { g1 = c; b1 = x; }
    else if (hp < 4) { g1 = x; b1 = c; }
    else if (hp < 5) { r1 = x; b1 = c; }
    else { r1 = c; b1 = x; }
    const m = l - c / 2;
    return {
      r: Math.round(clamp((r1 + m) * 255, 0, 255)),
      g: Math.round(clamp((g1 + m) * 255, 0, 255)),
      b: Math.round(clamp((b1 + m) * 255, 0, 255))
    };
  }

  function rgbToHsl(r, g, b) {
    const rn = r / 255;
    const gn = g / 255;
    const bn = b / 255;
    const max = Math.max(rn, gn, bn);
    const min = Math.min(rn, gn, bn);
    const d = max - min;
    const l = (max + min) / 2;
    if (d === 0) return { h: 0, s: 0, l };
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h;
    if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    return { h: (h * 60 + 360) % 360, s, l };
  }

  function parseColor(raw) {
    if (typeof raw !== 'string') return null;
    const str = raw.trim();
    if (!str) return null;

    const lower = str.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(NAMED_COLORS, lower)) {
      const c = NAMED_COLORS[lower];
      return { r: c[0], g: c[1], b: c[2], a: c[3] };
    }

    const hexMatch = HEX_RE.exec(str);
    if (hexMatch) {
      const hex = hexMatch[1];
      if (hex.length === 3 || hex.length === 4) {
        const r = parseInt(hex[0] + hex[0], 16);
        const g = parseInt(hex[1] + hex[1], 16);
        const b = parseInt(hex[2] + hex[2], 16);
        const a = hex.length === 4 ? parseInt(hex[3] + hex[3], 16) / 255 : 1;
        return { r, g, b, a };
      }
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
      return { r, g, b, a };
    }

    const funcMatch = FUNC_RE.exec(str);
    if (!funcMatch) return null;
    const fn = funcMatch[1].toLowerCase();
    const args = splitFuncArgs(funcMatch[2]);
    if (!args) return null;

    const a = parseAlpha(args.alpha);
    if (a === null) return null;

    if (fn === 'rgb' || fn === 'rgba') {
      const r = parseRgbChannel(args.channels[0]);
      const g = parseRgbChannel(args.channels[1]);
      const b = parseRgbChannel(args.channels[2]);
      if (r === null || g === null || b === null) return null;
      return { r, g, b, a };
    }

    const h = parseHue(args.channels[0]);
    const s = parsePctOrNum100(args.channels[1]);
    const l = parsePctOrNum100(args.channels[2]);
    if (h === null || s === null || l === null) return null;
    const rgb = hslToRgb(h, s, l);
    return { r: rgb.r, g: rgb.g, b: rgb.b, a };
  }

  function toLinear(channel255) {
    const c = clamp(channel255 / 255, 0, 1);
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }

  function relativeLuminance(color) {
    const rgb = typeof color === 'string' ? parseColor(color) : color;
    if (!rgb) return 0;
    return (
      0.2126 * toLinear(rgb.r) +
      0.7152 * toLinear(rgb.g) +
      0.0722 * toLinear(rgb.b)
    );
  }

  function contrastRatio(c1, c2) {
    const y1 = relativeLuminance(c1);
    const y2 = relativeLuminance(c2);
    const lighter = y1 > y2 ? y1 : y2;
    const darker = y1 > y2 ? y2 : y1;
    return (lighter + 0.05) / (darker + 0.05);
  }

  function toHex2(n) {
    const v = clamp(Math.round(n), 0, 255);
    return (v < 16 ? '0' : '') + v.toString(16);
  }

  function formatColor(r, g, b, a) {
    const rr = clamp(Math.round(r), 0, 255);
    const gg = clamp(Math.round(g), 0, 255);
    const bb = clamp(Math.round(b), 0, 255);
    if (a >= 0.9999) {
      return '#' + toHex2(rr) + toHex2(gg) + toHex2(bb);
    }
    const alpha = Math.round(clamp(a, 0, 1) * 10000) / 10000;
    return 'rgba(' + rr + ', ' + gg + ', ' + bb + ', ' + alpha + ')';
  }

  function lerpRgb(c1, c2, t) {
    const k = clamp(t, 0, 1);
    return {
      r: Math.round(c1.r + (c2.r - c1.r) * k),
      g: Math.round(c1.g + (c2.g - c1.g) * k),
      b: Math.round(c1.b + (c2.b - c1.b) * k)
    };
  }

  // Precomputed preset RGB values
  const PRESET_RGB = {};
  for (const name of Object.keys(PRESETS)) {
    const p = PRESETS[name];
    PRESET_RGB[name] = {
      page: parseColor(p.page),
      elevated: parseColor(p.elevated),
      hover: parseColor(p.hover),
      primaryText: parseColor(p.primaryText),
      secondaryText: parseColor(p.secondaryText)
    };
  }

  const RGB_LIGHT_WHITE = { r: 238, g: 240, b: 244 }; // #eef0f4
  const RGB_MID_LIGHT_HIGH = { r: 196, g: 200, b: 208 }; // #c4c8d0
  const RGB_MID_LIGHT_MED = { r: 154, g: 160, b: 166 }; // #9aa0a6
  const RGB_MID_LIGHT_LOW = { r: 122, g: 128, b: 138 }; // #7a808a
  const RGB_WATERMARK_HIGH = { r: 98, g: 104, b: 115 }; // #626873
  const RGB_WATERMARK_LOW = { r: 79, g: 84, b: 95 }; // #4f545f
  const RGB_OBSIDIAN = { r: 16, g: 17, b: 20 }; // #101114
  const RGB_THIN_RULE_BLACK = { r: 166, g: 172, b: 184 }; // #a6acb8
  const RGB_STROKE_BLACK = { r: 196, g: 201, b: 212 }; // #c4c9d4
  const RGB_RULE_LIGHT = { r: 72, g: 77, b: 87 }; // #484d57
  const RGB_ELEVATED_CAP = { r: 66, g: 72, b: 84 }; // #424854
  const RGB_MID_SURFACE_DARK = { r: 34, g: 37, b: 43 }; // #22252b
  const RGB_MID_SURFACE_LIGHT = { r: 56, g: 60, b: 70 }; // #383c46

  function isNeutralRgb(parsed, hsl) {
    const chroma = Math.max(parsed.r, parsed.g, parsed.b) - Math.min(parsed.r, parsed.g, parsed.b);
    return chroma <= 11 || hsl.s < 0.12;
  }

  function liftLightnessForContrast(h, s, minL, maxL, targetContrast, bgRgb) {
    let lo = minL;
    let hi = maxL;
    let best = hslToRgb(h, s, hi);
    for (let i = 0; i < 16; i++) {
      const mid = (lo + hi) * 0.5;
      const cand = hslToRgb(h, s, mid);
      if (contrastRatio(cand, bgRgb) >= targetContrast) {
        best = cand;
        hi = mid;
      } else {
        lo = mid;
      }
    }
    return best;
  }

  function lowerLightnessForBgContrast(h, s, minL, maxL, targetContrast, textRgb) {
    let lo = minL;
    let hi = maxL;
    let best = hslToRgb(h, s, lo);
    for (let i = 0; i < 16; i++) {
      const mid = (lo + hi) * 0.5;
      const cand = hslToRgb(h, s, mid);
      if (contrastRatio(textRgb, cand) >= targetContrast) {
        best = cand;
        lo = mid;
      } else {
        hi = mid;
      }
    }
    return best;
  }

  function transformTextColor(parsed, presetRgb) {
    const y = relativeLuminance(parsed);
    const hsl = rgbToHsl(parsed.r, parsed.g, parsed.b);

    if (isNeutralRgb(parsed, hsl)) {
      if (y < 0.04) {
        return presetRgb.primaryText;
      }
      if (y < 0.45) {
        if (y <= 0.184) {
          const t = (y - 0.04) / (0.184 - 0.04);
          return lerpRgb(RGB_MID_LIGHT_HIGH, RGB_MID_LIGHT_MED, t);
        }
        const t = (y - 0.184) / (0.45 - 0.184);
        return lerpRgb(RGB_MID_LIGHT_MED, RGB_MID_LIGHT_LOW, t);
      }
      if (y <= 0.84) {
        const t = (y - 0.45) / (0.84 - 0.45);
        return lerpRgb(RGB_WATERMARK_HIGH, RGB_WATERMARK_LOW, t);
      }
      return RGB_LIGHT_WHITE;
    }

    const targetS = Math.min(hsl.s, 0.78);
    const targetContrast = clamp(6.8 - y * 1.4, 5.5, 7.5);
    return liftLightnessForContrast(hsl.h, targetS, 0.28, 0.92, targetContrast, presetRgb.page);
  }

  function transformSurfaceColor(parsed, presetRgb) {
    const y = relativeLuminance(parsed);
    const hsl = rgbToHsl(parsed.r, parsed.g, parsed.b);

    if (isNeutralRgb(parsed, hsl)) {
      if (y >= 0.97) {
        return presetRgb.page;
      }
      if (y >= 0.45) {
        const t = (0.97 - y) / (0.97 - 0.45);
        const elevChroma =
          Math.max(presetRgb.elevated.r, presetRgb.elevated.g, presetRgb.elevated.b) -
          Math.min(presetRgb.elevated.r, presetRgb.elevated.g, presetRgb.elevated.b);
        const topRgb = elevChroma > 14 ? { r: 34, g: 39, b: 48 } : presetRgb.elevated;
        const botRgb = elevChroma > 14 ? { r: 62, g: 68, b: 78 } : RGB_ELEVATED_CAP;
        return lerpRgb(topRgb, botRgb, t);
      }
      if (y < 0.03) {
        return RGB_OBSIDIAN;
      }
      const t = (y - 0.03) / (0.45 - 0.03);
      return lerpRgb(RGB_MID_SURFACE_DARK, RGB_MID_SURFACE_LIGHT, t);
    }

    const targetS = Math.min(hsl.s, 0.62);
    // Selection-like pastel blues (e.g. #accef7, #c2dbff, #cfe2f3) get a distinct dark-blue tint
    if (hsl.h >= 195 && hsl.h <= 235 && y > 0.50 && hsl.s >= 0.15) {
      const selS = clamp(hsl.s, 0.42, 0.68);
      const selCand = hslToRgb(hsl.h, selS, 0.27);
      if (contrastRatio(presetRgb.primaryText, selCand) >= 7.0) {
        return selCand;
      }
      return lowerLightnessForBgContrast(hsl.h, selS, 0.14, 0.27, 7.0, presetRgb.primaryText);
    }

    if (y > 0.25) {
      const desiredL = clamp(0.28 - (y - 0.25) * 0.08, 0.20, 0.28);
      const initial = hslToRgb(hsl.h, targetS, desiredL);
      if (contrastRatio(presetRgb.primaryText, initial) >= 7.2) {
        return initial;
      }
      return lowerLightnessForBgContrast(hsl.h, targetS, 0.10, desiredL, 7.2, presetRgb.primaryText);
    }

    const clampedL = clamp(hsl.l, 0.18, 0.28);
    const cand = hslToRgb(hsl.h, targetS, clampedL);
    if (contrastRatio(presetRgb.primaryText, cand) >= 7.0) {
      return cand;
    }
    return lowerLightnessForBgContrast(hsl.h, targetS, 0.10, clampedL, 7.0, presetRgb.primaryText);
  }

  function transformRuleOrStroke(parsed, role, presetRgb) {
    const y = relativeLuminance(parsed);
    const hsl = rgbToHsl(parsed.r, parsed.g, parsed.b);
    const darkInk = role === 'thin-rule' ? RGB_THIN_RULE_BLACK : RGB_STROKE_BLACK;

    if (isNeutralRgb(parsed, hsl)) {
      if (y < 0.08) return darkInk;
      if (y > 0.50) return RGB_RULE_LIGHT;
      const t = (y - 0.08) / (0.50 - 0.08);
      return lerpRgb(darkInk, RGB_RULE_LIGHT, t);
    }

    const targetS = Math.min(hsl.s, 0.80);
    return liftLightnessForContrast(hsl.h, targetS, 0.34, 0.90, 5.6, presetRgb.page);
  }

  const RGB_OVERLAY_COOL_SLATE = { r: 148, g: 174, b: 214 };
  const RGB_OVERLAY_COOL_HIGHLIGHT = { r: 138, g: 180, b: 248 };

  function transformOverlayColor(parsed) {
    const y = relativeLuminance(parsed);
    const hsl = rgbToHsl(parsed.r, parsed.g, parsed.b);

    if (isNeutralRgb(parsed, hsl)) {
      if (y < 0.20) {
        return {
          rgb: RGB_OVERLAY_COOL_SLATE,
          a: clamp(Math.max(parsed.a, 0.28), 0.28, 0.44)
        };
      }
      return {
        rgb: RGB_OVERLAY_COOL_HIGHLIGHT,
        a: clamp(parsed.a, 0.28, 0.40)
      };
    }

    const targetS = clamp(hsl.s, 0.55, 0.80);
    const outRgb = hslToRgb(hsl.h, targetS, 0.62);
    return {
      rgb: outRgb,
      a: clamp(parsed.a, 0.30, 0.44)
    };
  }

  function transformColor(rawColor, role, presetName) {
    if (typeof rawColor !== 'string') return rawColor;

    const validPreset = Object.prototype.hasOwnProperty.call(PRESETS, presetName)
      ? presetName
      : 'charcoal';
    const validRole =
      role === 'text' ||
      role === 'surface' ||
      role === 'thin-rule' ||
      role === 'stroke' ||
      role === 'glyph-shape' ||
      role === 'overlay'
        ? role
        : 'surface';

    const cacheKey = validPreset + '|' + validRole + '|' + rawColor;
    const cached = transformCache.get(cacheKey);
    if (cached !== undefined) return cached;

    const parsed = parseColor(rawColor);
    if (!parsed) return rawColor;

    if (parsed.a === 0) {
      if (transformCache.size >= MAX_CACHE) {
        transformCache.delete(transformCache.keys().next().value);
      }
      transformCache.set(cacheKey, rawColor);
      return rawColor;
    }

    const presetRgb = PRESET_RGB[validPreset];
    let outRgb;
    let outAlpha = parsed.a;

    if (validRole === 'overlay') {
      const overlayRes = transformOverlayColor(parsed);
      outRgb = overlayRes.rgb;
      outAlpha = overlayRes.a;
    } else if (validRole === 'text' || validRole === 'glyph-shape') {
      outRgb = transformTextColor(parsed, presetRgb);
    } else if (validRole === 'thin-rule' || validRole === 'stroke') {
      outRgb = transformRuleOrStroke(parsed, validRole, presetRgb);
    } else {
      outRgb = transformSurfaceColor(parsed, presetRgb);
    }

    const result = formatColor(outRgb.r, outRgb.g, outRgb.b, outAlpha);

    if (transformCache.size >= MAX_CACHE) {
      transformCache.delete(transformCache.keys().next().value);
    }
    transformCache.set(cacheKey, result);
    return result;
  }

  function clearCache() {
    transformCache.clear();
  }

  const api = Object.freeze({
    PRESETS,
    parseColor,
    transformColor,
    relativeLuminance,
    contrastRatio,
    clearCache
  });

  if (typeof module === 'object' && module && typeof module.exports === 'object') {
    module.exports = api;
  } else {
    globalThis[Symbol.for('gddm.colorEngine.v1')] = api;
  }
})();
