const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  ndash: '–',
  mdash: '—',
  bull: '•',
  hellip: '…',
  eacute: 'é',
};

export function decodeEntities(s: string): string {
  return s.replace(/&(?:#(\d+)|#x([\da-f]+)|([a-z]+));/gi, (whole, dec, hex, name) => {
    if (name) return NAMED[name.toLowerCase()] ?? whole;
    const code = dec ? parseInt(dec, 10) : parseInt(hex, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  });
}

export function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '')
      .replace(/<li\b[^>]*>/gi, '\n• ')
      .replace(/<br\s*\/?>|<\/?(p|div|h\d|ul|ol|tr|table)\b[^>]*>|<\/li>/gi, '\n')
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^•\n+/gm, '• ')
    .trim();
}

/** A job page's text with its headings marked "## ", including the bold lines many sites use as headings. */
export function jobText(html: string): string {
  const mark = (_: string, inner: string) => {
    const t = htmlToText(inner).replace(/\s+/g, ' ').trim();
    return t && t.length <= 90 && !/[.,;]$/.test(t) ? `<p></p><p>## ${t.replace(/</g, '&lt;')}</p>` : `<p>${inner}</p>`;
  };
  return htmlToText(
    html
      .replace(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/gi, mark)
      .replace(
        /<(?:p|div)\b[^>]*>\s*(?:<(?:strong|b)\b[^>]*>)((?:(?!<\/?(?:p|div|li|ul|strong|b)\b)[\s\S])*)<\/(?:strong|b)>\s*(?:<br\s*\/?>\s*)?<\/(?:p|div)>/gi,
        mark,
      ),
  );
}
