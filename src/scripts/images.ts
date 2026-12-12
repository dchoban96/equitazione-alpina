/* Photos still loading come into focus when they arrive, instead of
   appearing at once (.is-loading in motion.css). Photos already in the
   browser's cache are left as they are; without JavaScript nothing changes. */
for (const img of document.querySelectorAll<HTMLImageElement>('main img[loading="lazy"]')) {
  if (img.complete) continue;
  img.classList.add('is-loading');
  const done = () => img.classList.remove('is-loading');
  img.addEventListener('load', done, { once: true });
  img.addEventListener('error', done, { once: true });
}
