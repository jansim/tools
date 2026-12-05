// Validates tools.json and media/tools.json. Run: node scripts/check-tools.mjs
import { readFileSync, existsSync } from 'node:fs';

const KNOWN = new Set(['slug', 'name', 'emoji', 'description', 'tags', 'keywords', 'url', 'screenshot', 'embed', 'source', 'added', 'output']);
const errors = [];
// Two registries: tools.json (folders at the repo root) and media/tools.json (folders in media/).
const FILES = [['tools.json', ''], ['media/tools.json', 'media/']];
const seen = new Set();
const emojis = new Map();
const counts = [];
for (const [file, dir] of FILES) {
let tools;
try {
  tools = JSON.parse(readFileSync(file, 'utf8'));
} catch (e) {
  console.error(file + ' is not valid JSON: ' + e.message);
  process.exit(1);
}
if (!Array.isArray(tools)) errors.push(file + ' must be an array');
counts.push(`${file}: ${Array.isArray(tools) ? tools.length : 0}`);

for (const [i, t] of (Array.isArray(tools) ? tools : []).entries()) {
  const at = `${file} #${i} (${t.slug || '?'})`;
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(t.slug || '')) errors.push(`${at}: slug must be kebab-case`);
  if (seen.has(t.slug)) errors.push(`${at}: duplicate slug (slugs are unique across both registries)`);
  seen.add(t.slug);
  if (t.emoji && emojis.has(t.emoji)) errors.push(`${at}: emoji ${t.emoji} is already used by ${emojis.get(t.emoji)}`);
  else if (t.emoji) emojis.set(t.emoji, t.slug);
  if (!t.name) errors.push(`${at}: name is required`);
  if (typeof t.emoji !== 'string' || !t.emoji.trim()) errors.push(`${at}: emoji is required (a single emoji)`);
  else {
    const g = [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(t.emoji)].map((x) => x.segment);
    if (g.length !== 1 || g.some((x) => !/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(x))) errors.push(`${at}: emoji must be exactly one emoji, nothing else`);
  }
  if (!t.description) errors.push(`${at}: description is required`);
  if (!Array.isArray(t.tags) || !t.tags.length) errors.push(`${at}: tags must be a non-empty array`);
  else if (t.tags.some((g) => !/^[a-z0-9-]+$/.test(g))) errors.push(`${at}: tags must be lowercase, no spaces or #`);
  if (t.keywords && !Array.isArray(t.keywords)) errors.push(`${at}: keywords must be an array`);
  if (t.output !== undefined) {
    const outs = Array.isArray(t.output) ? t.output : [t.output];
    if (!outs.length || outs.some((o) => !['image', 'video'].includes(o)) || new Set(outs).size !== outs.length) {
      errors.push(`${at}: output must be "image", "video" or an array of both`);
    }
  }
  if (t.embed !== undefined && typeof t.embed !== 'boolean') errors.push(`${at}: embed must be true/false`);
  if (t.added && !/^\d{4}-\d{2}-\d{2}$/.test(t.added)) errors.push(`${at}: added must be YYYY-MM-DD`);
  for (const k of Object.keys(t)) if (!KNOWN.has(k)) errors.push(`${at}: unknown field "${k}"`);
  if (t.url) {
    if (!/^https?:\/\//.test(t.url)) errors.push(`${at}: url must be absolute (https://…); omit it for tools in this repo`);
  } else if (!existsSync(`${dir}${t.slug}/index.html`)) {
    errors.push(`${at}: no url given and ${dir}${t.slug}/index.html does not exist`);
  }
  if (t.screenshot && !/^https?:\/\//.test(t.screenshot) && !existsSync(t.screenshot)) {
    errors.push(`${at}: screenshot ${t.screenshot} does not exist`);
  }
}
}

if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(`OK (${counts.join(', ')})`);
