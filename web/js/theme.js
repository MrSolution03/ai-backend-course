// Runs before the first paint, so the page does not flash in the wrong colours.
try {
  const value = localStorage.getItem("aibe:theme");
  if (value) document.documentElement.dataset.theme = value;
} catch { /* storage is blocked: follow the system setting */ }
