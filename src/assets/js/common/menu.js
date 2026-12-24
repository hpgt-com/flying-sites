// Menyen på alle sidene.

// --- Meny ---
// Åpnes med knappen, lukkes med knappen, Escape eller et klikk utenfor.
document.querySelectorAll(".site-menu").forEach(function (menu) {
  var button = menu.querySelector(".site-menu__button");
  var panel = menu.querySelector(".site-menu__panel");
  button.hidden = false;
  function setOpen(open) {
    panel.hidden = !open;
    button.setAttribute("aria-expanded", String(open));
  }
  button.addEventListener("click", function () { setOpen(panel.hidden); });
  document.addEventListener("click", function (ev) { if (!panel.hidden && !menu.contains(ev.target)) setOpen(false); });
  document.addEventListener("keydown", function (ev) {
    if (ev.key === "Escape" && !panel.hidden) { setOpen(false); button.focus(); }
  });
});
