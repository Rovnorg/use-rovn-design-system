/** Status is a mark and a word together. The author supplies the word in
 * <span data-status="STATE">word</span>; the renderer supplies the mark and a
 * status token colour. Amber is not a state and has no entry here. */
export const statusMarks = { checked: '✓', blocked: '✕', attention: '!', waiting: '○', attested: '●', reported: '□', conflict: '≠', 'not-applicable': '/' };

export function validateStatusMarkup(html) {
  for (const [, state, word] of String(html ?? '').matchAll(/<span\b[^>]*\bdata-status="([^"]*)"[^>]*>([\s\S]*?)<\/span>/g)) {
    if (!Object.hasOwn(statusMarks, state)) throw new Error(`Unsupported status: ${state}. Use ${Object.keys(statusMarks).join(', ')}.`);
    // Look for a character of text outside the tags. Nothing is stripped, so nothing can be left half stripped.
    if (!/(?:^|>)[^<]*[^\s<]/.test(word)) throw new Error(`Status "${state}" needs a word; a mark or colour alone does not carry the meaning.`);
  }
  return html;
}
