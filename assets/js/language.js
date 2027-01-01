// Opens the site in the language of the browser. Runs before the page is drawn.
// Addresses without /fr/ follow the browser, unless the visitor picked a language.

(() => {
  const KEY = "language";
  const root = document.documentElement;
  const french = /** @type {HTMLLinkElement | null} */ (document.querySelector('link[hreflang="fr"]'));

  document.addEventListener("click", (event) => {
    const link = /** @type {Element} */ (event.target).closest(".languages a");
    if (!link) return;
    try {
      localStorage.setItem(KEY, /** @type {string} */ (link.getAttribute("hreflang")));
    } catch {
      // Storage is blocked: the choice lasts for this page only.
    }
  });

  if (root.lang !== "en" || !french) return;
  let choice;
  try {
    choice = localStorage.getItem(KEY);
  } catch {
    // Without storage, a redirect would make the English pages unreachable.
    return;
  }
  const spoken = navigator.languages.map((tag) => tag.slice(0, 2).toLowerCase());
  const wanted = choice ?? spoken.find((tag) => tag === "en" || tag === "fr");
  if (wanted === "fr") location.replace(new URL(french.href).pathname + location.search + location.hash);
})();
