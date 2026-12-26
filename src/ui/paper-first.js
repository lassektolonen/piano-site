/**
 * The paper the player chose, on the page before it is first drawn: a classic script, run
 * where it stands in the head, after the style sheet and before the app's modules. On a tablet
 * WebKit paints the status bar's strip in the colour of the strip fixed at the top edge
 * (`.top-edge` in style.css), and a first frame on the default paper would be what it finds.
 * The app's own setting of the paper (src/app.js, *The paper*) does the same again later.
 * It reads the settings as src/storage/settings.js keeps them; anything it cannot read leaves
 * the default paper.
 */
try {
  const paper = JSON.parse(localStorage.getItem('piano.settings.v1') ?? '{}').paper;
  if (paper === 'white' || paper === 'night') {
    document.documentElement.dataset.paper = paper;
    const colour = getComputedStyle(document.documentElement).getPropertyValue('--paper').trim();
    if (colour) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', colour);
  }
} catch {
  // No storage, or nothing readable in it: the default paper.
}
