/** Reads src/tokens.css so Office exports and tests share the one colour source. */
import fs from 'node:fs';

const css = fs.readFileSync(new URL('./tokens.css', import.meta.url), 'utf8');
export const tokens = Object.fromEntries([...css.matchAll(/--([\w-]+):([^;]+);/g)].map(([, name, value]) => [name, value.trim()]));

/** Resolve a token to [r, g, b]. Translucent values are flattened onto white,
 * because Office rules and borders take an opaque colour. */
export function rgb(name) {
  const value = tokens[name];
  if (value == null) throw new Error(`Unknown design token: ${name}.`);
  const alias = value.match(/^var\(--([\w-]+)\)$/);
  if (alias) return rgb(alias[1]);
  const hex = value.match(/^#([0-9A-F]{6})$/i);
  if (hex) return [0, 2, 4].map(index => parseInt(hex[1].slice(index, index + 2), 16));
  const alpha = value.match(/^rgb\((\d+) (\d+) (\d+) \/ (\.\d+)\)$/);
  if (alpha) return alpha.slice(1, 4).map(channel => Math.round(255 + (Number(channel) - 255) * Number(alpha[4])));
  throw new Error(`Design token ${name} is not a colour.`);
}
/** Six-digit hex without the hash, as OOXML writes colours. */
export const officeColor = name => rgb(name).map(channel => channel.toString(16).padStart(2, '0')).join('').toUpperCase();
