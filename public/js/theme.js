// Runs in <head> before first paint, so the pinned hero is laid out once and
// never shifts. "motion" only means the visitor has not asked for less motion.
(function () {
  var root = document.documentElement;
  root.classList.add("js");
  var motion = window.matchMedia(
    "(prefers-reduced-motion: no-preference)",
  ).matches;
  if (motion) root.classList.add("motion");

  // A hop from another ankitraj.cloud page carries where its header and
  // eyebrow capsules were, so this page can open from the same shapes.
  var ride =
    /^#ride=(\d{1,4})\.(\d{1,4})\.(\d{1,4})\.(\d{1,3})(?:\.([01]))?$/.exec(
      location.hash,
    );
  if (!ride) return;
  history.replaceState(history.state, "", location.pathname + location.search);
  if (!motion) return;
  root.classList.add("arriving");
  root.style.setProperty("--ride-bw", ride[1] + "px");
  root.dataset.ride = [ride[2], ride[3], ride[4], ride[5] || 0].join(".");
})();
