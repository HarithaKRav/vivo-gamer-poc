import {
  moveInstrumentation, optimizePicture, prioritizeImage, isAboveTheFold,
} from '../../scripts/scripts.js';

// campaign image: full width (max 540px) on mobile, at most 543px wide on tablet and desktop
const IMAGE_BREAKPOINTS = [{ media: '(min-width: 768px)', width: '1100' }, { width: '750' }];
// benefit icons are shown at 50px
const ICON_BREAKPOINTS = [{ width: '100' }];

/**
 * Hero Banner: dark campaign banner with eyebrow, heading, a list of benefits and an image.
 * Rows with a single cell are the image and the heading, rows with two cells are benefits.
 * @param {Element} block The block element
 */
export default function decorate(block) {
  const content = document.createElement('div');
  content.className = 'hero-banner-content';
  const media = document.createElement('div');
  media.className = 'hero-banner-image';
  const benefits = document.createElement('ul');
  benefits.className = 'hero-banner-benefits';

  [...block.children].forEach((row) => {
    const cells = [...row.children];
    if (cells.length > 1) {
      const [iconCell, textCell] = cells;
      const li = document.createElement('li');
      moveInstrumentation(row, li);
      const picture = iconCell.querySelector('picture');
      if (picture) {
        picture.classList.add('hero-banner-benefit-icon');
        li.append(picture);
        optimizePicture(picture, ICON_BREAKPOINTS);
      }
      const text = document.createElement('div');
      text.className = 'hero-banner-benefit-text';
      text.append(...textCell.childNodes);
      li.append(text);
      benefits.append(li);
      return;
    }

    const [cell] = cells;
    if (!cell) return;
    const picture = cell.querySelector('picture');
    if (picture && !cell.textContent.trim()) {
      media.append(picture);
      return;
    }
    [...cell.children].forEach((el) => {
      if (!/^H[1-6]$/.test(el.tagName)) el.classList.add('hero-banner-eyebrow');
      content.append(el);
    });
  });

  if (benefits.children.length) content.append(benefits);
  block.replaceChildren(content);
  if (media.children.length) {
    // the campaign image is the LCP element when the banner is at the top of the page
    const eager = isAboveTheFold(block);
    const picture = optimizePicture(media.querySelector('picture'), IMAGE_BREAKPOINTS, eager);
    if (eager) prioritizeImage(picture.querySelector('img'));
    block.append(media);
  } else block.classList.add('no-image');
}
