// Runs in <head> before first paint, so the pinned hero is laid out once and
// never shifts. "motion" only means the visitor has not asked for less motion.
(function () {
  var root = document.documentElement;
  root.classList.add("js");
  if (window.matchMedia("(prefers-reduced-motion: no-preference)").matches) {
    root.classList.add("motion");
  }
})();
