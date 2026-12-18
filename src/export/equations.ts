// Canvas shows an equation as a picture from its own server, and sends the same
// equation as MathML next to it. Browsers draw MathML themselves, so a saved page
// keeps its maths without the internet, and after the school leaves Canvas.

const MATHML = 'x-canvaslms-safe-mathml';

/** Equation pictures turned into MathML. The result still has to go through the sanitizer. */
export function inlineEquations(html: string): string {
  if (!html.includes(MATHML)) return html;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  for (const img of doc.querySelectorAll(`img[${MATHML}]`)) {
    const math = new DOMParser()
      .parseFromString(img.getAttribute(MATHML) ?? '', 'text/html')
      .querySelector('math');
    if (!math) continue;
    // For Markdown, which writes equations as LaTeX.
    const latex = img.getAttribute('data-equation-content') ?? img.getAttribute('title');
    if (latex) math.setAttribute('data-latex', latex.trim());
    img.replaceWith(math);
  }
  return doc.body.innerHTML;
}
