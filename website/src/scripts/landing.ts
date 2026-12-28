// The landing page: the hero demo, and the logos that change the headline.
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function fill(svg: Element | null, p: number) {
  const dots = svg?.querySelectorAll('.dot') ?? [];
  const on = Math.round(p * dots.length);
  dots.forEach((d, i) => d.classList.toggle('on', i < on));
}

// Hero: a cursor presses Download course on the captured page, and the course saves.
const FILES = [
  'Syllabus.pdf',
  'Lecture 01 - Academic Writing week 1.pdf',
  'Lecture 02 - Academic Writing week 2.pdf',
  'Week 1 - Core reading.pdf',
  'Lecture 03 - Academic Writing week 3.pdf',
  'Assignment 1 brief.pdf',
  'Lecture 04 - Academic Writing week 4.pdf',
  'Week 4 - Background article.pdf',
  'Rubric.pdf',
  'Lecture 05 - Academic Writing week 5.pdf',
  'Course schedule',
  'Assignment 2',
  'Practice exam.pdf',
  'Formula sheet.pdf',
  'Midterm project',
  'Grades.csv',
  'Deadlines.ics',
];
const stage = document.querySelector<HTMLElement>('[data-stage]');
let run = 0;
async function demo() {
  if (!stage) return;
  const card = stage.querySelector<HTMLElement>('.export-card')!;
  const cursor = stage.querySelector<SVGElement>('.cursor');
  const ring = stage.querySelector('[data-ring="hero"]');
  const replay = document.querySelector<HTMLButtonElement>('[data-replay]')!;
  const el = (name: string) => stage.querySelector<HTMLElement>(`[data-${name}]`)!;
  const id = ++run;
  const total = 54;
  const set = (done: number) => {
    const p = done / total;
    fill(ring, p);
    el('pct').textContent = `${Math.round(p * 100)}%`;
    el('count').textContent = `${done} of ${total} files`;
    el('bar').style.width = `${p * 100}%`;
  };
  const finish = () => {
    set(total);
    card.classList.add('shown', 'done');
    stage.classList.add('carded');
    el('name').textContent = 'Academic Writing is saved';
    el('count').textContent = '54 files, 27 MB, in Downloads';
    el('recent').innerHTML = [
      'Files, pages and assignments',
      'Quizzes, discussions and announcements',
      'Your grades and every deadline',
    ]
      .map((t) => `<li><svg class="icon" aria-hidden="true"><use href="#i-check"></use></svg>${t}</li>`)
      .join('');
    replay.hidden = false;
  };
  stage.classList.add('demo-ready');
  stage.classList.remove('carded');
  card.classList.remove('shown', 'done');
  replay.hidden = true;
  el('name').textContent = 'Saving Academic Writing';
  el('recent').innerHTML = '';
  set(0);
  if (reduced) return finish();

  const button = stage.querySelector('.target')!;
  const target = button.getBoundingClientRect();
  const box = stage.querySelector('.window')!.getBoundingClientRect();
  // On a phone only the card is there: no page to click on, so it just saves.
  if (cursor && cursor.getBoundingClientRect().width) {
    cursor.style.left = '70%';
    cursor.style.top = '74%';
    await wait(450);
    if (id !== run) return;
    cursor.style.left = `${target.left - box.left + target.width * 0.55}px`;
    cursor.style.top = `${target.top - box.top + target.height * 0.45}px`;
    await wait(1200);
    if (id !== run) return;
    cursor.classList.add('click');
    button.classList.add('pressed');
    await wait(180);
    cursor.classList.remove('click');
    button.classList.remove('pressed');
  }
  await wait(220);
  card.classList.add('shown');
  stage.classList.add('carded');
  for (let done = 1; done <= total; done++) {
    await wait(done < 6 ? 110 : 55);
    if (id !== run) return;
    set(done);
    if (done % 3 === 0) {
      const list = el('recent');
      list.insertAdjacentHTML(
        'afterbegin',
        `<li><svg class="icon" aria-hidden="true"><use href="#i-check"></use></svg><span>${FILES[(done / 3) % FILES.length]}</span></li>`,
      );
      while (list.children.length > 3) list.lastElementChild!.remove();
    }
  }
  await wait(250);
  if (id === run) finish();
}
if (stage) {
  document.querySelector('[data-replay]')!.addEventListener('click', () => void demo());
  // Start when the stage is on screen, once.
  new IntersectionObserver((entries, io) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    io.disconnect();
    void demo();
  }).observe(stage);
}

// "Open it in …": each logo names itself in the headline and says what goes there.
const swap = document.querySelector<HTMLElement>('[data-swap]');
if (swap) {
  const name = swap.querySelector<HTMLElement>('[data-swap-name]')!;
  const text = swap.querySelector<HTMLElement>('[data-swap-text]')!;
  const buttons = [...swap.querySelectorAll<HTMLButtonElement>('[data-tool]')];
  let held = reduced;
  let at = 0;
  const show = (i: number) => {
    at = i;
    buttons.forEach((b, n) => b.setAttribute('aria-pressed', String(n === i)));
    name.textContent = buttons[i]!.dataset.tool!;
    text.textContent = buttons[i]!.dataset.text!;
  };
  buttons.forEach((b, i) => {
    // A mouse only has to pass over; the first touch of any kind stops the slow walk.
    b.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && ((held = true), show(i)));
    b.addEventListener('click', () => ((held = true), show(i)));
    b.addEventListener('focus', () => b.matches(':focus-visible') && ((held = true), show(i)));
  });
  let seen = false;
  new IntersectionObserver(([e]) => (seen = e!.isIntersecting), { threshold: 0.5 }).observe(swap);
  const walk = setInterval(() => {
    if (held) return clearInterval(walk);
    if (seen && !document.hidden) show((at + 1) % buttons.length);
  }, 2600);
}

// The file window: folders open in place, and a file opens on top of the page. PDFs go to a tab on
// phones, which can't show one inside a page, and so does any click that asks for a new tab.
for (const folder of document.querySelectorAll<HTMLButtonElement>('[data-folder]')) {
  folder.addEventListener('click', () => {
    const open = folder.getAttribute('aria-expanded') !== 'true';
    folder.setAttribute('aria-expanded', String(open));
    (folder.nextElementSibling as HTMLElement).hidden = !open;
  });
}
for (const more of document.querySelectorAll<HTMLButtonElement>('[data-show-all]')) {
  more.addEventListener('click', () => {
    const list = more.closest('.files-list')!;
    list.classList.add('all');
    // The button goes, so the focus moves to the first row it brought.
    list.querySelector<HTMLElement>(':scope > ul > li:nth-child(6) > .file')?.focus({ preventScroll: true });
  });
}
const look = document.querySelector<HTMLDialogElement>('[data-look]');
if (look) {
  const body = look.querySelector<HTMLElement>('[data-look-body]')!;
  const openInTab = look.querySelector<HTMLAnchorElement>('[data-look-open]')!;
  for (const file of document.querySelectorAll<HTMLAnchorElement>('[data-file]')) {
    file.addEventListener('click', async (e) => {
      const framed = file.dataset.file === 'html' || file.dataset.file === 'pdf';
      if (e.metaKey || e.ctrlKey || e.shiftKey || (file.dataset.file === 'pdf' && matchMedia('(pointer: coarse)').matches)) return;
      e.preventDefault();
      const list = file.closest('.files-list')!;
      list.querySelector('.selected')?.classList.remove('selected');
      file.classList.add('selected');
      look.querySelector('[data-look-name]')!.textContent = file.querySelector('.fname')!.textContent;
      openInTab.href = file.href;
      body.replaceChildren();
      look.showModal();
      if (framed) {
        const frame = document.createElement('iframe');
        frame.title = file.querySelector('.fname')!.textContent!;
        frame.src = file.href;
        body.append(frame);
        return;
      }
      const pre = document.createElement('pre');
      body.append(pre);
      try {
        const answer = await fetch(file.href);
        if (!answer.ok) throw new Error(String(answer.status));
        // As text, never as HTML.
        pre.textContent = await answer.text();
      } catch {
        pre.textContent = "This file couldn't be loaded. Try opening it in a tab.";
      }
    });
  }
  look.querySelector('[data-look-close]')!.addEventListener('click', () => look.close());
  look.addEventListener('click', (e) => e.target === look && look.close());
  look.addEventListener('close', () => body.replaceChildren());
}

// The reviews wait while nobody can see them, or after Pause.
const reviews = document.querySelector('[data-reviews]');
if (reviews) new IntersectionObserver(([e]) => reviews.classList.toggle('offscreen', !e!.isIntersecting)).observe(reviews);
document.querySelector('[data-hold]')?.addEventListener('click', (e) => {
  (e.currentTarget as HTMLElement).textContent = reviews?.classList.toggle('held') ? 'Play' : 'Pause';
});
