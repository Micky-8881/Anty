// Tabs: one panel at a time, with the mouse or the arrow keys.

/** `list` holds the buttons (role="tab", aria-controls); `changed` runs after another panel is shown. */
export function createTabs(list, changed) {
  const tabs = [...list.querySelectorAll('[role="tab"]')];
  function pick(chosen) {
    for (const tab of tabs) {
      const on = tab === chosen;
      tab.setAttribute('aria-selected', on);
      tab.tabIndex = on ? 0 : -1;
      document.getElementById(tab.getAttribute('aria-controls')).hidden = !on;
    }
    changed();
  }
  list.addEventListener('click', (event) => {
    const tab = event.target.closest('[role="tab"]');
    if (tab) pick(tab);
  });
  list.addEventListener('keydown', (event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    const next = tabs[(tabs.indexOf(document.activeElement) + step + tabs.length) % tabs.length];
    pick(next);
    next.focus();
    event.preventDefault();
  });
}
