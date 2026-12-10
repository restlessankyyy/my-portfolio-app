// Runs in <head> before first paint, so the pinned hero is laid out once and
// never shifts. "motion" only means the visitor has not asked for less motion.
(function () {
  var root = document.documentElement;
  root.classList.add("js");
  var motion = window.matchMedia(
    "(prefers-reduced-motion: no-preference)",
  ).matches;
  if (motion) root.classList.add("motion");

  // Holiday theme from 1 December to 6 January (Epiphany) in the visitor's
  // own calendar, unless they switched it off. ?holiday=on|off previews it.
  var day = new Date();
  var season =
    day.getMonth() === 11 || (day.getMonth() === 0 && day.getDate() <= 6);
  var force = /[?&]holiday=(on|off)(?:&|$)/.exec(location.search);
  var optedOut = false;
  try {
    optedOut = localStorage.getItem("holiday") === "off";
  } catch (e) {
    // Storage can be blocked; the theme then simply follows the calendar.
  }
  if (season || force) root.dataset.season = "on";
  if (force ? force[1] === "on" : season && !optedOut) {
    root.classList.add("holiday");
  }

  // A hop from another ankitraj.cloud page carries where its header and
  // eyebrow capsules were, so this page can open from the same shapes.
  if (location.hash.indexOf("#ride=") !== 0) return;
  var ride =
    /^#ride=(\d{1,4})\.(\d{1,4})\.(\d{1,4})\.(\d{1,3})(?:\.([01]))?$/.exec(
      location.hash,
    );
  history.replaceState(history.state, "", location.pathname + location.search);
  if (!ride) return;
  if (!motion) return;
  root.classList.add("arriving");
  root.style.setProperty("--ride-bw", ride[1] + "px");
  root.dataset.ride = [ride[2], ride[3], ride[4], ride[5] || 0].join(".");
})();
