#!/usr/bin/env node
/**
 * Build an inline SVG <symbol> sprite from official cloud icon sets, for
 * self-contained architecture diagrams (no external images, CSP-safe).
 *
 * Sources (pinned, fetched once with `npm pack` into ~/.cache/arch-icons):
 *   aws-icons@3.3.0      official AWS Architecture Icons (MIT packaging)
 *   simple-icons@16.40.0 brand marks (Cloudflare, GitHub, Terraform, ...)
 *
 * Usage:
 *   node icon-sprite.js <id>=<source> [...] > sprite.svg
 *
 *   source forms:
 *     aws:architecture-service/AWSLambda    AWS service icon (coloured tile)
 *     aws:architecture-group/Region         AWS group icon
 *     aws:resource/User                     AWS resource icon (dark line art
 *                                           is switched to currentColor)
 *     aws:category/Compute                  AWS category icon
 *     si:cloudflare                         brand mark on a white tile
 *
 *   list icons:  node icon-sprite.js --list aws:architecture-service
 *
 * Output: <svg><defs><symbol id="i-<id>" viewBox="...">...</symbol>...</defs></svg>
 * Reference with <use href="#i-<id>" width="56" height="56"/>.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const PACKAGES = { aws: 'aws-icons@3.3.0', si: 'simple-icons@16.40.0' };
const CACHE = path.join(os.homedir(), '.cache', 'arch-icons');

function packageDir(key) {
  const spec = PACKAGES[key];
  const dir = path.join(CACHE, spec);
  if (!fs.existsSync(path.join(dir, 'package'))) {
    fs.mkdirSync(dir, { recursive: true });
    const tgz = execFileSync('npm', ['pack', spec, '--silent'], { cwd: dir }).toString().trim().split('\n').pop();
    execFileSync('tar', ['xzf', tgz], { cwd: dir });
  }
  return path.join(dir, 'package');
}

let siData;
function brandHex(slug) {
  if (!siData) {
    const raw = JSON.parse(fs.readFileSync(path.join(packageDir('si'), 'data', 'simple-icons.json'), 'utf8'));
    siData = Array.isArray(raw) ? raw : raw.icons;
  }
  const entry = siData.find((i) => (i.slug || i.title.toLowerCase().replace(/[^a-z0-9]/g, '')) === slug);
  return entry ? `#${entry.hex}` : '#333333';
}

function symbol(id, source) {
  const [kind, name] = source.split(/:(.+)/);
  if (!/^[a-z][\w-]*$/i.test(id)) throw new Error(`bad id "${id}"`);
  if (!name || /\.\.|^\//.test(name)) throw new Error(`bad source "${source}"`);

  if (kind === 'aws') {
    const svg = fs.readFileSync(path.join(packageDir('aws'), 'icons', `${name}.svg`), 'utf8');
    const viewBox = /viewBox="([^"]+)"/.exec(svg)[1];
    let inner = svg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').replace(/<title>[\s\S]*?<\/title>/g, '');
    // Resource icons are dark line art for light backgrounds: follow the text colour instead.
    if (name.startsWith('resource/')) inner = inner.replace(/fill="#242f3e"/gi, 'fill="currentColor"');
    return `<symbol id="i-${id}" viewBox="${viewBox}">${inner}</symbol>`;
  }
  if (kind === 'si') {
    const svg = fs.readFileSync(path.join(packageDir('si'), 'icons', `${name}.svg`), 'utf8');
    const d = /<path d="([^"]+)"/.exec(svg)[1];
    return (
      `<symbol id="i-${id}" viewBox="0 0 64 64">` +
      `<rect x="1" y="1" width="62" height="62" rx="10" fill="#fff" stroke="#d5dbdb" stroke-width="2"/>` +
      `<g transform="translate(14 14) scale(1.5)"><path fill="${brandHex(name)}" d="${d}"/></g></symbol>`
    );
  }
  throw new Error(`unknown source kind "${kind}" (use aws: or si:)`);
}

const args = process.argv.slice(2);
if (args[0] === '--list') {
  const [kind, sub = ''] = (args[1] || 'aws:architecture-service').split(':');
  const dir = path.join(packageDir(kind), 'icons', sub);
  console.log(fs.readdirSync(dir).map((f) => f.replace(/\.svg$/, '')).join('\n'));
  process.exit(0);
}
if (!args.length) {
  console.error('usage: icon-sprite.js <id>=<aws:path|si:slug> ...');
  process.exit(1);
}
const symbols = args.map((a) => {
  const [id, source] = a.split(/=(.+)/);
  return symbol(id, source);
});
process.stdout.write(`<svg xmlns="http://www.w3.org/2000/svg" style="display:none"><defs>\n${symbols.join('\n')}\n</defs></svg>\n`);
