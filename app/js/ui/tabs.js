// A list of tabs, picked with the mouse or the arrow keys.

/**
 * `list` holds the buttons (role="tab"), `across` of them in each row; `picked`
 * gets the one that is chosen and shows what goes with it.
 */
export function createTabs(list, across, picked) {
  const tabs = [...list.querySelectorAll('[role="tab"]')];
  function pick(chosen) {
    for (const tab of tabs) {
      tab.setAttribute('aria-selected', tab === chosen);
      tab.tabIndex = tab === chosen ? 0 : -1;
    }
    picked(chosen);
  }
  list.addEventListener('click', (event) => {
    const tab = event.target.closest('[role="tab"]');
    if (tab) pick(tab);
  });
  list.addEventListener('keydown', (event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: across, ArrowUp: -across }[event.key];
    if (!step) return;
    const next = tabs[(tabs.indexOf(document.activeElement) + step + tabs.length) % tabs.length];
    pick(next);
    next.focus();
    event.preventDefault();
  });
}
