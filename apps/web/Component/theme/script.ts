// Apart from the hook, because the server puts the script on the page.
export const KEY = "penparty:theme";
export const DEVICE_DARK = "(prefers-color-scheme: dark)";

/**
 * Runs before anything is painted, so pages never flash in the other theme.
 * Keeps `data-theme` on the page up to date from then on: it is the person's
 * own choice, or else what their device uses.
 */
export const themeScript = `(() => {
  // What was kept under the name the app had before.
  try {
    for (const store of [localStorage, sessionStorage])
      for (const key of Object.keys(store)) {
        if (!key.startsWith("sketchwiz:")) continue;
        const name = key.replace("sketchwiz:", "penparty:");
        if (store.getItem(name) === null) store.setItem(name, store.getItem(key));
        store.removeItem(key);
      }
  } catch {}
  const device = matchMedia("${DEVICE_DARK}");
  const apply = () => {
    let theme;
    try { theme = localStorage.getItem("${KEY}"); } catch {}
    if (theme !== "light" && theme !== "dark") theme = device.matches ? "dark" : "light";
    document.documentElement.dataset.theme = theme;
  };
  apply();
  device.addEventListener("change", apply);
  addEventListener("storage", (event) => event.key === "${KEY}" && apply());
})()`;
