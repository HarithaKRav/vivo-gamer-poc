import {
  loadHeader,
  loadFooter,
  decorateIcons,
  decorateSections,
  decorateBlocks,
  decorateTemplateAndTheme,
  waitForFirstImage,
  loadSection,
  loadSections,
  loadCSS,
  toClassName,
  createOptimizedPicture,
} from './aem.js';

/**
 * Blocks that hold the page's largest above-the-fold image (the LCP element).
 * When one of them is in the first two sections, those sections are loaded eagerly.
 */
const LCP_BLOCKS = ['hero-banner'];

/**
 * The site's Content-Security-Policy requires Trusted Types (require-trusted-types-for 'script').
 * The boilerplate assigns HTML fetched from this site (e.g. the nav and footer fragments) with
 * innerHTML and loads scripts by URL, so a default policy lets these values through.
 */
function setupTrustedTypes() {
  if (!window.trustedTypes?.createPolicy || window.trustedTypes.defaultPolicy) return;
  try {
    window.trustedTypes.createPolicy('default', {
      createHTML: (html) => html,
      createScriptURL: (url) => url,
    });
  } catch (e) {
    // eslint-disable-next-line no-console
    console.warn('Trusted Types default policy could not be created', e);
  }
}

setupTrustedTypes();

/**
 * Moves all the attributes from a given elmenet to another given element.
 * @param {Element} from the element to copy attributes from
 * @param {Element} to the element to copy attributes to
 */
export function moveAttributes(from, to, attributes) {
  if (!attributes) {
    // eslint-disable-next-line no-param-reassign
    attributes = [...from.attributes].map(({ nodeName }) => nodeName);
  }
  attributes.forEach((attr) => {
    const value = from.getAttribute(attr);
    if (value) {
      to?.setAttribute(attr, value);
      from.removeAttribute(attr);
    }
  });
}

/**
 * Move instrumentation attributes from a given element to another given element.
 * @param {Element} from the element to copy attributes from
 * @param {Element} to the element to copy attributes to
 */
export function moveInstrumentation(from, to) {
  moveAttributes(
    from,
    to,
    [...from.attributes]
      .map(({ nodeName }) => nodeName)
      .filter((attr) => attr.startsWith('data-aue-') || attr.startsWith('data-richtext-')),
  );
}

/**
 * Replaces an authored picture with one whose renditions match the size it is displayed at,
 * so small icons and logos don't download the default 750px / 2000px renditions.
 * Only images served by Edge Delivery (media_ urls on this origin) are resized; others, e.g.
 * images in the Universal Editor, are left untouched.
 * @param {Element} picture The picture element
 * @param {Object[]} breakpoints Breakpoints and rendition widths, see createOptimizedPicture
 * @param {Boolean} eager Whether the image is needed for LCP
 * @returns {Element} The picture that is now in place of the given one
 */
export function optimizePicture(picture, breakpoints, eager = false) {
  const img = picture?.querySelector('img');
  if (!img) return picture;
  let url;
  try {
    url = new URL(img.getAttribute('src'), window.location.href);
  } catch (e) {
    return picture;
  }
  if (url.origin !== window.location.origin || !url.pathname.includes('/media_')) {
    if (eager) img.setAttribute('loading', 'eager');
    return picture;
  }

  const optimized = createOptimizedPicture(url.href, img.alt, eager, breakpoints);
  const optimizedImg = optimized.querySelector('img');
  ['width', 'height', 'title'].forEach((attr) => {
    if (img.hasAttribute(attr)) optimizedImg.setAttribute(attr, img.getAttribute(attr));
  });
  if (picture.className) optimized.className = picture.className;
  moveInstrumentation(picture, optimized);
  moveInstrumentation(img, optimizedImg);
  picture.replaceWith(optimized);
  return optimized;
}

/**
 * Marks the image as the page's LCP image, so the browser fetches it right away.
 * @param {Element} img The image element
 */
export function prioritizeImage(img) {
  if (!img) return;
  img.setAttribute('loading', 'eager');
  img.setAttribute('fetchpriority', 'high');
}

/**
 * Whether the block is in one of the first sections, i.e. likely above the fold.
 * @param {Element} block The block element
 * @param {Number} count The number of sections that count as above the fold
 */
export function isAboveTheFold(block, count = 2) {
  const section = block.closest('.section');
  if (!section?.parentElement) return false;
  const sections = [...section.parentElement.querySelectorAll(':scope > .section')];
  const index = sections.indexOf(section);
  return index > -1 && index < count;
}

/**
 * Waits for the LCP image of the section: a prioritized image if there is one, the first image
 * otherwise.
 * @param {Element} section The section element
 */
async function waitForLcpImage(section) {
  const prioritized = section.querySelector('img[fetchpriority="high"]');
  if (!prioritized) {
    await waitForFirstImage(section);
    return;
  }
  await new Promise((resolve) => {
    if (prioritized.complete) {
      resolve();
      return;
    }
    prioritized.addEventListener('load', resolve);
    prioritized.addEventListener('error', resolve);
  });
}

/**
 * Loads the sections needed for LCP: the first section, and the second one too if it holds the
 * LCP block (e.g. when a slim announcement banner is the first section).
 * @param {Element} main The main element
 */
async function loadEagerSections(main) {
  const sections = [...main.querySelectorAll(':scope > div.section')];
  if (!sections.length) return;
  const selector = LCP_BLOCKS.map((name) => `.${name}`).join(',');
  const last = Math.max(sections.slice(0, 2).findIndex((s) => s.querySelector(selector)), 0);
  for (let i = 0; i <= last; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await loadSection(sections[i], i === last ? waitForLcpImage : null);
  }
}

/**
 * load fonts.css and set a session storage flag
 */
async function loadFonts() {
  await loadCSS(`${window.hlx.codeBasePath}/styles/fonts.css`);
  try {
    if (!window.location.hostname.includes('localhost')) sessionStorage.setItem('fonts-loaded', 'true');
  } catch (e) {
    // do nothing
  }
}

/**
 * Builds all synthetic blocks in a container element.
 * @param {Element} main The container element
 */
function buildAutoBlocks() {
  try {
    // TODO: add auto block, if needed
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('Auto Blocking failed', error);
  }
}

/**
 * Decorates formatted links to style them as buttons.
 * @param {HTMLElement} main The main container element
 */
export function decorateButtons(main) {
  main.querySelectorAll('p a[href]').forEach((a) => {
    a.title = a.title || a.textContent;
    const p = a.closest('p');
    const text = a.textContent.trim();

    // quick structural checks
    if (a.querySelector('img') || p.textContent.trim() !== text) return;

    // skip URL display links
    try {
      if (new URL(a.href).href === new URL(text, window.location).href) return;
    } catch { /* continue */ }

    // require authored formatting for buttonization
    const strong = a.closest('strong');
    const em = a.closest('em');
    if (!strong && !em) return;

    p.className = 'button-wrapper';
    a.className = 'button';
    if (strong && em) { // high-impact call-to-action
      a.classList.add('accent');
      const outer = strong.contains(em) ? strong : em;
      outer.replaceWith(a);
    } else if (strong) {
      a.classList.add('primary');
      strong.replaceWith(a);
    } else {
      a.classList.add('secondary');
      em.replaceWith(a);
    }
  });
}

/**
 * Applies the authored section anchor IDs, so sections can be targeted by same-page links.
 * @param {Element} main The container element
 */
function decorateSectionAnchors(main) {
  main.querySelectorAll(':scope > .section[data-anchor]').forEach((section) => {
    section.id = toClassName(section.dataset.anchor);
  });
}

/**
 * Decorates the main element.
 * @param {Element} main The main element
 */
// eslint-disable-next-line import/prefer-default-export
export function decorateMain(main) {
  decorateIcons(main);
  buildAutoBlocks(main);
  decorateSections(main);
  decorateSectionAnchors(main);
  decorateBlocks(main);
  decorateButtons(main);
}

/**
 * Loads everything needed to get to LCP.
 * @param {Element} doc The container element
 */
async function loadEager(doc) {
  document.documentElement.lang = 'pt-BR';
  decorateTemplateAndTheme();
  const main = doc.querySelector('main');
  if (main) {
    decorateMain(main);
    document.body.classList.add('appear');
    await loadEagerSections(main);
  }

  try {
    /* if desktop (proxy for fast connection) or fonts already loaded, load fonts.css */
    if (window.innerWidth >= 900 || sessionStorage.getItem('fonts-loaded')) {
      loadFonts();
    }
  } catch (e) {
    // do nothing
  }
}

/**
 * Loads everything that doesn't need to be delayed.
 * @param {Element} doc The container element
 */
async function loadLazy(doc) {
  loadHeader(doc.querySelector('header'));

  const main = doc.querySelector('main');
  await loadSections(main);

  const { hash } = window.location;
  const element = hash ? doc.getElementById(hash.substring(1)) : false;
  if (hash && element) element.scrollIntoView();

  loadFooter(doc.querySelector('footer'));

  loadCSS(`${window.hlx.codeBasePath}/styles/lazy-styles.css`);
  loadFonts();
}

/**
 * Loads everything that happens a lot later,
 * without impacting the user experience.
 */
function loadDelayed() {
  // eslint-disable-next-line import/no-cycle
  window.setTimeout(() => import('./delayed.js'), 3000);
  // load anything that can be postponed to the latest here
}

async function loadPage() {
  await loadEager(document);
  await loadLazy(document);
  loadDelayed();
}

loadPage();
