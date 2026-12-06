#!/usr/bin/env node
/**
 * Record docs/architecture.html as an animated GIF for the README.
 * GitHub shows .html files as source and never runs their scripts, so the
 * README embeds this GIF and links the interactive page.
 *
 * The page's clock (performance.now + requestAnimationFrame) is replaced with
 * a virtual one, so every frame is exact no matter how slow screenshots are.
 *
 * Also writes a static 2x PNG (no flow selected) with --png <file>, the
 * fallback the README links for viewers that block animation.
 *
 * Usage: node record-gif.js [out.gif] [--flows page-view,deploy] [--fps 12] [--width 1560] [--png docs/architecture.png]
 */

const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer');
const { PNG } = require('pngjs');
const { GIFEncoder, quantize, applyPalette } = require('gifenc');

const ROOT = path.resolve(__dirname, '../../../..');
const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args.splice(i, 2)[1] : def;
};
const fps = Number(opt('fps', 12));
const width = Number(opt('width', 1560));
const pngOut = opt('png', '');
const flowsArg = opt('flows', '');
const out = path.resolve(args[0] || path.join(ROOT, 'docs', 'architecture.gif'));
if (!(fps > 0 && fps <= 30) || !(width >= 400 && width <= 2400)) throw new Error('fps must be 1-30, width 400-2400');

(async () => {
  const browser = await puppeteer.launch({ headless: true });
  try {
    const page = await browser.newPage();
    // Height follows the diagram's 1720x975 viewBox; the stage is clipped below.
    await page.setViewport({ width: 1760, height: 1400, deviceScaleFactor: 1 });
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }, { name: 'prefers-reduced-motion', value: 'no-preference' }]);
    await page.evaluateOnNewDocument(() => {
      let t = 0;
      let queue = [];
      performance.now = () => t;
      window.requestAnimationFrame = (cb) => queue.push(cb);
      window.cancelAnimationFrame = () => {};
      window.__advance = (ms) => {
        t += ms;
        const q = queue;
        queue = [];
        q.forEach((cb) => cb(t));
      };
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('file://' + path.join(ROOT, 'docs', 'architecture.html'), { waitUntil: 'load' });
    if (errors.length) throw new Error('page errors: ' + errors.join('; '));

    // Stop CSS dash animations so frames only change where the packet moves.
    await page.addStyleTag({ content: '*{animation:none!important;transition:none!important}' });

    const ids = await page.$$eval('#flowbtns button', (bs) => bs.map((b) => b.dataset.flow));
    const wanted = flowsArg ? flowsArg.split(',') : ids;
    const unknown = wanted.filter((id) => !ids.includes(id));
    if (unknown.length) throw new Error('unknown flow(s): ' + unknown.join(', '));

    const dia = await page.$('#dia');
    const clip = await dia.boundingBox();
    const scale = width / clip.width;
    const height = Math.round(clip.height * scale);
    await page.setViewport({ width: 1760, height: 1400, deviceScaleFactor: scale });

    if (pngOut) {
      // Static view: every component at full strength, no flow highlighted.
      await page.setViewport({ width: 1760, height: 1400, deviceScaleFactor: 2 });
      await page.evaluate(() => {
        document.querySelector('#dia').classList.remove('focus');
        document.querySelector('#packet').style.display = 'none';
        document.querySelectorAll('#dia .on, #dia .now, #dia .sel').forEach((el) => el.classList.remove('on', 'now', 'sel'));
        document.querySelectorAll('#dia .edge').forEach((el) => el.setAttribute('marker-end', 'url(#m-n)'));
      });
      fs.writeFileSync(path.resolve(pngOut), Buffer.from(await page.screenshot({ clip, type: 'png' })));
      console.log(`${path.relative(ROOT, path.resolve(pngOut))}: ${(fs.statSync(pngOut).size / 1048576).toFixed(2)} MB`);
      await page.reload({ waitUntil: 'load' });
      await page.addStyleTag({ content: '*{animation:none!important;transition:none!important}' });
      await page.setViewport({ width: 1760, height: 1400, deviceScaleFactor: scale });
    }

    const shot = async () => PNG.sync.read(Buffer.from(await page.screenshot({ clip, type: 'png' })));
    const select = async (id) => {
      await page.click(`#flowbtns button[data-flow="${id}"]`);
      await page.evaluate(() => window.__advance(0));
    };

    // One palette for the whole GIF, sampled from every flow so each flow colour is in it.
    // Index 255 is reserved as "unchanged since the previous frame" (transparent).
    const samples = [];
    for (const id of wanted) {
      await select(id);
      samples.push((await shot()).data);
    }
    const palette = quantize(Buffer.concat(samples), 255);
    while (palette.length < 255) palette.push([0, 0, 0]);
    palette.push([0, 0, 0]);
    const KEEP = 255;

    const gif = GIFEncoder();
    const frameMs = 1000 / fps;
    let shown = null; // what the viewer currently sees
    let pending = null; // frame held back so identical frames merge into one longer frame
    let frames = 0;
    const flush = () => {
      if (!pending) return;
      gif.writeFrame(pending.index, pending.w, pending.h, {
        palette: frames ? undefined : palette,
        delay: Math.round(pending.delay),
        repeat: 0,
        transparent: frames > 0,
        transparentIndex: KEEP,
        dispose: 1,
      });
      frames++;
      pending = null;
    };
    const grab = async (delay) => {
      const png = await shot();
      const index = applyPalette(png.data, palette);
      if (!shown) {
        shown = index;
        pending = { index, w: png.width, h: png.height, delay };
        return;
      }
      const diff = new Uint8Array(index.length).fill(KEEP);
      let changed = 0;
      for (let i = 0; i < index.length; i++) {
        if (index[i] !== shown[i]) { diff[i] = index[i]; changed++; }
      }
      if (!changed) { pending.delay += delay; return; }
      flush();
      shown = index;
      pending = { index: diff, w: png.width, h: png.height, delay };
    };
    const step = () => page.evaluate((ms) => {
      window.__advance(ms);
      return [...document.querySelectorAll('#steps li')].findIndex((li) => li.classList.contains('now'));
    }, frameMs);

    for (const id of wanted) {
      await select(id);
      // Play until the narration wraps back to step 1 (after the page's end-of-flow hold).
      let last = 0;
      for (let n = 0; n < 60 * fps; n++) {
        await grab(frameMs);
        const now = await step();
        if (now < last) break;
        last = now;
      }
    }
    flush();
    gif.finish();
    fs.writeFileSync(out, gif.bytes());
    console.log(`${path.relative(ROOT, out)}: ${frames} frames, ${width}x${height}, ${(fs.statSync(out).size / 1048576).toFixed(2)} MB`);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
