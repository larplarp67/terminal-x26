// Shared by app/layout.tsx (server) and components/pop-out.tsx (client).

/** Event the early script fires when the install state changes. */
export const INSTALL_CHANGE_EVENT = 'x26-install-change';

/**
 * Runs before React loads (app/layout.tsx): Chrome fires `beforeinstallprompt` once, often before
 * the page hydrates, so it has to be caught this early or the Install button never learns about it.
 */
export const INSTALL_CAPTURE_SCRIPT = `(function () {
  var s = (window.__x26Install = { prompt: null, installed: false });
  addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    s.prompt = e;
    dispatchEvent(new Event('${INSTALL_CHANGE_EVENT}'));
  });
  addEventListener('appinstalled', function () {
    s.prompt = null;
    s.installed = true;
    dispatchEvent(new Event('${INSTALL_CHANGE_EVENT}'));
  });
})();`;
