/** QR codes as inline SVG, so they stay sharp in print. The symbol comes from
 * qrcode-generator (MIT); tests decode it again from the printed PDF page. */
import qrcode from 'qrcode-generator';

const quiet = 4; // modules of white the QR specification requires on every side

export function qrSvg(text, label) {
  if (!/^[\x20-\x7e]+$/.test(text)) throw new Error('A QR link must be plain ASCII.');
  const code = qrcode(0, 'M'); code.addData(text, 'Byte'); code.make();
  const count = code.getModuleCount(); let path = '';
  for (let row = 0; row < count; row++) for (let column = 0; column < count; column++) {
    if (!code.isDark(row, column)) continue;
    let run = 1; while (column + run < count && code.isDark(row, column + run)) run++;
    path += `M${column + quiet} ${row + quiet}h${run}v1h-${run}z`; column += run;
  }
  const size = count + quiet * 2;
  const name = label.replace(/[&<>"]/g, character => `&#${character.charCodeAt(0)};`);
  return `<svg class="qr" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" role="img" aria-label="${name}"><path d="${path}"/></svg>`;
}
