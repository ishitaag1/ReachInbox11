const ALLOWED = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'P', 'DIV', 'BR', 'SPAN', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'A', 'H1', 'H2', 'H3', 'FONT']);

/** Minimal allow-list sanitiser for email bodies authored in our editor. */
export function sanitizeHtml(html: string): string {
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
  const root = doc.body.firstElementChild!;
  const walk = (el: Element) => {
    for (const child of [...el.children]) {
      if (!ALLOWED.has(child.tagName)) {
        walk(child); // sanitise descendants before they are hoisted into the parent
        child.replaceWith(...(['SCRIPT', 'STYLE', 'IFRAME'].includes(child.tagName) ? [] : [...child.childNodes]));
        continue;
      }
      for (const attr of [...child.attributes]) {
        const keep = (child.tagName === 'A' && attr.name === 'href' && /^(https?:|mailto:)/i.test(attr.value)) || attr.name === 'size' || attr.name === 'style';
        if (!keep || /javascript:|expression\(|url\(/i.test(attr.value)) child.removeAttribute(attr.name);
      }
      if (child.tagName === 'A') {
        child.setAttribute('target', '_blank');
        child.setAttribute('rel', 'noreferrer');
      }
      walk(child);
    }
  };
  walk(root);
  return root.innerHTML;
}
