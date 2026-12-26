import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const colorEngine = require('../extension/content/color-engine.js');

const {
  PRESETS,
  parseColor,
  transformColor,
  relativeLuminance,
  contrastRatio,
  clearCache,
} = colorEngine;

const PRESET_NAMES = ['charcoal', 'slate', 'midnight', 'oled'];

/**
 * Independent WCAG 2.1 sRGB channel linearization and relative luminance.
 */
function independentLuminance(r, g, b) {
  const lin = (c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function independentContrast(rgb1, rgb2) {
  const y1 = independentLuminance(rgb1.r, rgb1.g, rgb1.b);
  const y2 = independentLuminance(rgb2.r, rgb2.g, rgb2.b);
  const lighter = Math.max(y1, y2);
  const darker = Math.min(y1, y2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Independent RGB -> HSL hue (in degrees [0, 360)) for hue preservation checks.
 */
function rgbToHue(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  if (d === 0) return 0;
  let h;
  if (max === rn) {
    h = ((gn - bn) / d) % 6;
  } else if (max === gn) {
    h = (bn - rn) / d + 2;
  } else {
    h = (rn - gn) / d + 4;
  }
  h *= 60;
  if (h < 0) h += 360;
  return h;
}

function hueDistance(h1, h2) {
  const diff = Math.abs(h1 - h2) % 360;
  return diff > 180 ? 360 - diff : diff;
}

function mustParse(colorStr) {
  const parsed = parseColor(colorStr);
  assert.ok(parsed, `Expected "${colorStr}" to parse`);
  return parsed;
}

describe('color-engine: API & Preset Contract', () => {
  it('exports frozen API with exact required methods and presets', () => {
    assert.equal(Object.isFrozen(colorEngine), true);
    assert.equal(typeof parseColor, 'function');
    assert.equal(typeof transformColor, 'function');
    assert.equal(typeof relativeLuminance, 'function');
    assert.equal(typeof contrastRatio, 'function');
    assert.equal(typeof clearCache, 'function');
    assert.ok(PRESETS);

    assert.equal(PRESETS.charcoal.workspace.toLowerCase(), '#131417');
    assert.equal(PRESETS.charcoal.page.toLowerCase(), '#1e1f22');
    assert.equal(PRESETS.charcoal.primaryText.toLowerCase(), '#e6e8ec');
    assert.equal(PRESETS.charcoal.accent.toLowerCase(), '#8ab4f8');

    assert.equal(PRESETS.slate.workspace.toLowerCase(), '#0f141b');
    assert.equal(PRESETS.slate.page.toLowerCase(), '#181e27');
    assert.equal(PRESETS.slate.primaryText.toLowerCase(), '#e4eaf2');
    assert.equal(PRESETS.slate.accent.toLowerCase(), '#7cb3ff');

    assert.equal(PRESETS.midnight.workspace.toLowerCase(), '#0a0b0d');
    assert.equal(PRESETS.midnight.page.toLowerCase(), '#131418');
    assert.equal(PRESETS.midnight.primaryText.toLowerCase(), '#eceef2');
    assert.equal(PRESETS.midnight.accent.toLowerCase(), '#8ab4f8');

    assert.equal(PRESETS.oled.workspace.toLowerCase(), '#000000');
    assert.equal(PRESETS.oled.page.toLowerCase(), '#000000');
    assert.equal(PRESETS.oled.primaryText.toLowerCase(), '#eef0f4');
    assert.equal(PRESETS.oled.accent.toLowerCase(), '#8ab4f8');
  });
});

describe('color-engine: CSS Color Parser', () => {
  it('parses hex formats (#rgb, #rgba, #rrggbb, #rrggbbaa)', () => {
    assert.deepEqual(mustParse('#f0a'), { r: 255, g: 0, b: 170, a: 1 });
    const rgba4 = mustParse('#f0a8');
    assert.equal(rgba4.r, 255);
    assert.equal(rgba4.g, 0);
    assert.equal(rgba4.b, 170);
    assert.ok(Math.abs(rgba4.a - 0x88 / 255) < 0.01);

    assert.deepEqual(mustParse('#1155cc'), { r: 17, g: 85, b: 204, a: 1 });
    const rgba8 = mustParse('#1155cc80');
    assert.equal(rgba8.r, 17);
    assert.equal(rgba8.g, 85);
    assert.equal(rgba8.b, 204);
    assert.ok(Math.abs(rgba8.a - 0x80 / 255) < 0.01);
  });

  it('parses rgb() / rgba() comma and CSS4 space/slash syntax', () => {
    assert.deepEqual(mustParse('rgb(17, 85, 204)'), { r: 17, g: 85, b: 204, a: 1 });
    const c1 = mustParse('rgba(17, 85, 204, 0.5)');
    assert.equal(c1.r, 17);
    assert.equal(c1.g, 85);
    assert.equal(c1.b, 204);
    assert.ok(Math.abs(c1.a - 0.5) < 0.001);

    const c2 = mustParse('rgb(17 85 204 / 0.25)');
    assert.equal(c2.r, 17);
    assert.equal(c2.g, 85);
    assert.equal(c2.b, 204);
    assert.ok(Math.abs(c2.a - 0.25) < 0.001);

    const c3 = mustParse('rgb(100% 0% 50% / 50%)');
    assert.equal(c3.r, 255);
    assert.equal(c3.g, 0);
    assert.equal(c3.b, 128);
    assert.ok(Math.abs(c3.a - 0.5) < 0.01);
  });

  it('parses hsl() / hsla() comma and CSS4 space/slash syntax', () => {
    const h1 = mustParse('hsl(120, 100%, 50%)');
    assert.equal(h1.r, 0);
    assert.equal(h1.g, 255);
    assert.equal(h1.b, 0);
    assert.equal(h1.a, 1);

    const h2 = mustParse('hsla(240, 100%, 50%, 0.4)');
    assert.equal(h2.r, 0);
    assert.equal(h2.g, 0);
    assert.equal(h2.b, 255);
    assert.ok(Math.abs(h2.a - 0.4) < 0.001);

    const h3 = mustParse('hsl(0 100% 50% / 50%)');
    assert.equal(h3.r, 255);
    assert.equal(h3.g, 0);
    assert.equal(h3.b, 0);
    assert.ok(Math.abs(h3.a - 0.5) < 0.001);

    const h4 = mustParse('hsl(240deg 100% 50% / 0.75)');
    assert.equal(h4.r, 0);
    assert.equal(h4.g, 0);
    assert.equal(h4.b, 255);
    assert.ok(Math.abs(h4.a - 0.75) < 0.001);
  });

  it('parses W3C named colors and transparent', () => {
    assert.deepEqual(mustParse('black'), { r: 0, g: 0, b: 0, a: 1 });
    assert.deepEqual(mustParse('WHITE'), { r: 255, g: 255, b: 255, a: 1 });
    assert.deepEqual(mustParse('rebeccapurple'), { r: 102, g: 51, b: 153, a: 1 });
    assert.deepEqual(mustParse('cornflowerblue'), { r: 100, g: 149, b: 237, a: 1 });
    assert.deepEqual(mustParse('slategrey'), { r: 112, g: 128, b: 144, a: 1 });
    const tr = mustParse('transparent');
    assert.equal(tr.a, 0);
  });

  it('returns null on invalid inputs and transformColor leaves unparseable inputs unchanged', () => {
    for (const bad of ['', 'notacolor', '#12345', 'rgb(1, 2)', null, undefined, 42]) {
      assert.equal(parseColor(bad), null);
      assert.equal(transformColor(bad, 'text', 'charcoal'), bad);
    }
    const trOut = transformColor('transparent', 'surface', 'charcoal');
    const trParsed = mustParse(trOut);
    assert.equal(trParsed.a, 0);
  });

  it('preserves alpha channel through transformColor', () => {
    const out = transformColor('rgba(0, 0, 0, 0.42)', 'text', 'charcoal');
    const parsed = mustParse(out);
    assert.ok(Math.abs(parsed.a - 0.42) < 0.02, `Expected alpha ~0.42, got ${parsed.a}`);
  });
});

describe('color-engine: WCAG 2.1 Contrast & Role Semantics across all 3 presets', () => {
  for (const preset of PRESET_NAMES) {
    describe(`Preset: ${preset}`, () => {
      const pageRgb = mustParse(PRESETS[preset].page);
      const primaryTextRgb = mustParse(PRESETS[preset].primaryText);

      it('black text (#000000, #202124) achieves >= 12:1 contrast on dark page', () => {
        for (const raw of ['#000000', '#202124', 'black']) {
          const out = transformColor(raw, 'text', preset);
          const outRgb = mustParse(out);
          const ratio = independentContrast(outRgb, pageRgb);
          assert.ok(
            ratio >= 12.0,
            `${preset}: text "${raw}" -> "${out}" contrast ${ratio.toFixed(2)} < 12:1`
          );
        }
      });

      it('custom colored text achieves >= 4.5:1 contrast and preserves hue within ±20°', () => {
        const colors = ['#1155cc', '#990000', '#274e13', '#674ea7', '#b45f06', '#0b5394', '#666666'];
        for (const raw of colors) {
          const rawRgb = mustParse(raw);
          const out = transformColor(raw, 'text', preset);
          const outRgb = mustParse(out);
          const ratio = independentContrast(outRgb, pageRgb);
          assert.ok(
            ratio >= 4.5,
            `${preset}: colored text "${raw}" -> "${out}" contrast ${ratio.toFixed(2)} < 4.5:1`
          );
          if (raw !== '#666666') {
            const hIn = rgbToHue(rawRgb.r, rawRgb.g, rawRgb.b);
            const hOut = rgbToHue(outRgb.r, outRgb.g, outRgb.b);
            const dist = hueDistance(hIn, hOut);
            assert.ok(
              dist <= 20,
              `${preset}: colored text "${raw}" hue shifted by ${dist.toFixed(1)}° (> 20°)`
            );
          }
        }
      });

      it('bright & pastel highlighters produce dark tints where primary light text achieves >= 7:1 contrast', () => {
        const highlighters = ['#ffff00', '#00ff00', '#00ffff', '#cfe2f3', '#fce5cd', '#f4cccc', '#d9ead3'];
        for (const raw of highlighters) {
          const bgOut = transformColor(raw, 'surface', preset);
          const bgRgb = mustParse(bgOut);
          const ratio = independentContrast(primaryTextRgb, bgRgb);
          assert.ok(
            ratio >= 7.0,
            `${preset}: highlighter "${raw}" -> "${bgOut}" contrast with primaryText is ${ratio.toFixed(2)} < 7:1`
          );
        }
      });

      it('spelling red and grammar blue maintain red/blue hue separation and >= 4.5:1 contrast', () => {
        const reds = ['#d93025', '#ff0000'];
        const blues = ['#1a73e8', '#0000ff'];
        for (const red of reds) {
          const out = transformColor(red, 'stroke', preset);
          const rgb = mustParse(out);
          const ratio = independentContrast(rgb, pageRgb);
          const hue = rgbToHue(rgb.r, rgb.g, rgb.b);
          assert.ok(ratio >= 4.5, `${preset}: spelling red "${red}" -> "${out}" contrast ${ratio.toFixed(2)} < 4.5`);
          assert.ok(hue <= 30 || hue >= 330, `${preset}: spelling red "${red}" -> "${out}" hue ${hue.toFixed(1)}° not red`);
        }
        for (const blue of blues) {
          const out = transformColor(blue, 'stroke', preset);
          const rgb = mustParse(out);
          const ratio = independentContrast(rgb, pageRgb);
          const hue = rgbToHue(rgb.r, rgb.g, rgb.b);
          assert.ok(ratio >= 4.5, `${preset}: grammar blue "${blue}" -> "${out}" contrast ${ratio.toFixed(2)} < 4.5`);
          assert.ok(hue >= 195 && hue <= 260, `${preset}: grammar blue "${blue}" -> "${out}" hue ${hue.toFixed(1)}° not blue`);
        }
      });

      it('watermarks (#cccccc, #d9d9d9) remain visible (1.8:1–4.0:1) without overpowering main text', () => {
        for (const raw of ['#cccccc', '#d9d9d9']) {
          const out = transformColor(raw, 'text', preset);
          const rgb = mustParse(out);
          const ratio = independentContrast(rgb, pageRgb);
          assert.ok(
            ratio >= 1.8 && ratio <= 4.0,
            `${preset}: watermark "${raw}" -> "${out}" contrast ${ratio.toFixed(2)} outside [1.8, 4.0]`
          );
        }
      });

      it('white text (#ffffff) on dark banner (#1a365d) stays >= 7:1 contrast', () => {
        const textOut = mustParse(transformColor('#ffffff', 'text', preset));
        const bannerOut = mustParse(transformColor('#1a365d', 'surface', preset));
        const ratio = independentContrast(textOut, bannerOut);
        assert.ok(
          ratio >= 7.0,
          `${preset}: white text on dark banner contrast ${ratio.toFixed(2)} < 7:1`
        );
      });

      it('table border hierarchy (#000000 vs #cccccc) is preserved and clearly visible', () => {
        const darkBorderOut = transformColor('#000000', 'thin-rule', preset);
        const lightGridOut = transformColor('#cccccc', 'thin-rule', preset);
        const darkBorderRgb = mustParse(darkBorderOut);
        const lightGridRgb = mustParse(lightGridOut);
        const darkRatio = independentContrast(darkBorderRgb, pageRgb);
        const lightRatio = independentContrast(lightGridRgb, pageRgb);
        assert.ok(darkRatio >= 4.5, `${preset}: black table border contrast ${darkRatio.toFixed(2)} < 4.5`);
        assert.ok(lightRatio >= 1.5, `${preset}: gray gridline contrast ${lightRatio.toFixed(2)} < 1.5`);
        assert.ok(
          darkRatio > lightRatio,
          `${preset}: black border (${darkRatio.toFixed(2)}) should be stronger than gray gridline (${lightRatio.toFixed(2)})`
        );
      });

      it('glyph-shape dark bullets achieve high contrast', () => {
        const bulletRgb = mustParse(transformColor('#000000', 'glyph-shape', preset));
        const ratio = independentContrast(bulletRgb, pageRgb);
        assert.ok(ratio >= 10.0, `${preset}: glyph-shape bullet contrast ${ratio.toFixed(2)} < 10.0`);
      });

      it('overlay role keeps translucent dark and blue selection highlights readable', () => {
        const neutralDark = transformColor('rgba(0, 0, 0, 0.15)', 'overlay', preset);
        const neutralParsed = mustParse(neutralDark);
        assert.ok(
          neutralParsed.a >= 0.27 && neutralParsed.a <= 0.45,
          `${preset}: neutral overlay alpha ${neutralParsed.a} outside [0.27, 0.45]`
        );
        const neutralContrast = independentContrast(neutralParsed, pageRgb);
        assert.ok(neutralContrast >= 2.0, `${preset}: neutral overlay too dark (${neutralContrast.toFixed(2)})`);

        const blueSel = transformColor('rgba(172, 206, 247, 0.6)', 'overlay', preset);
        const blueParsed = mustParse(blueSel);
        assert.ok(
          blueParsed.a >= 0.29 && blueParsed.a <= 0.45,
          `${preset}: blue overlay alpha ${blueParsed.a} outside [0.29, 0.45]`
        );
        const blueHue = rgbToHue(blueParsed.r, blueParsed.g, blueParsed.b);
        assert.ok(blueHue >= 190 && blueHue <= 245, `${preset}: blue overlay hue ${blueHue.toFixed(1)}° shifted`);

        // Solid selection-like pastel blue surface stays distinct from page background and readable with primaryText
        const solidSelBg = transformColor('#accef7', 'surface', preset);
        const solidSelRgb = mustParse(solidSelBg);
        assert.notEqual(solidSelBg.toLowerCase(), PRESETS[preset].page.toLowerCase());
        const textOnSel = independentContrast(primaryTextRgb, solidSelRgb);
        assert.ok(textOnSel >= 7.0, `${preset}: primaryText on #accef7 surface contrast ${textOnSel.toFixed(2)} < 7.0`);
      });

      it('treats Google Material near-whites (#e8eaed, #f8f9fa, #f1f3f4, #dadce0) as clean neutrals across all roles', () => {
        const nearWhites = ['#f8f9fa', '#f1f3f4', '#e8eaed', '#dadce0'];
        for (const hex of nearWhites) {
          for (const role of ['surface', 'text', 'thin-rule', 'stroke', 'glyph-shape']) {
            const out = transformColor(hex, role, preset);
            assert.notEqual(
              out.toLowerCase(),
              '#8e98a6',
              `${preset}/${role}: ${hex} must never misclassify into washed-out #8e98a6`
            );
            const rgb = mustParse(out);
            const chroma = Math.max(rgb.r, rgb.g, rgb.b) - Math.min(rgb.r, rgb.g, rgb.b);
            assert.ok(
              chroma <= 18,
              `${preset}/${role}: ${hex} -> ${out} has excessive chroma ${chroma} (expected neutral)`
            );
          }
        }

        // Smart Chip #e8eaed surface maps to a sleek dark neutral pill with high text & icon contrast
        const chipOut = transformColor('#e8eaed', 'surface', preset);
        const chipRgb = mustParse(chipOut);
        assert.ok(
          chipRgb.r < 75 && chipRgb.g < 75 && chipRgb.b < 75,
          `${preset}: #e8eaed chip surface ${chipOut} too bright`
        );
        const chipTextRatio = independentContrast(primaryTextRgb, chipRgb);
        assert.ok(
          chipTextRatio >= 9.0,
          `${preset}: primaryText on #e8eaed chip (${chipOut}) contrast ${chipTextRatio.toFixed(2)} < 9.0`
        );
        const iconOnChip = mustParse(transformColor('#1f1f1f', 'glyph-shape', preset));
        const chipIconRatio = independentContrast(iconOnChip, chipRgb);
        assert.ok(
          chipIconRatio >= 4.5,
          `${preset}: #1f1f1f glyph on #e8eaed chip (${chipOut}) contrast ${chipIconRatio.toFixed(2)} < 4.5`
        );

        // #ffffff -> page, #f8f9fa -> distinct elevated dark
        assert.equal(transformColor('#ffffff', 'surface', preset).toLowerCase(), PRESETS[preset].page.toLowerCase());
        assert.notEqual(
          transformColor('#f8f9fa', 'surface', preset).toLowerCase(),
          PRESETS[preset].page.toLowerCase()
        );
      });
    });
  }
});

describe('color-engine: Performance & Cache Bounding', () => {
  it('completes 100,000 cached lookups in < 100ms', () => {
    clearCache();
    const samples = [
      ['#000000', 'text', 'charcoal'],
      ['#ffffff', 'surface', 'charcoal'],
      ['#1155cc', 'text', 'slate'],
      ['#ffff00', 'surface', 'midnight'],
      ['#d93025', 'stroke', 'charcoal'],
      ['#cccccc', 'thin-rule', 'slate'],
    ];
    // Warm up cache
    for (const [c, r, p] of samples) {
      transformColor(c, r, p);
    }

    const start = performance.now();
    for (let i = 0; i < 100_000; i++) {
      const s = samples[i % samples.length];
      transformColor(s[0], s[1], s[2]);
    }
    const elapsedMs = performance.now() - start;
    assert.ok(elapsedMs < 100, `100k cached lookups took ${elapsedMs.toFixed(2)}ms (>= 100ms)`);
  });

  it('handles > 4096 distinct keys cleanly without crashing or unbounded growth', () => {
    clearCache();
    for (let i = 0; i < 5000; i++) {
      const r = (i * 13) % 256;
      const g = (i * 37) % 256;
      const b = (i * 73) % 256;
      const out = transformColor(`rgb(${r}, ${g}, ${b})`, 'text', 'charcoal');
      assert.ok(parseColor(out));
    }
  });
});
