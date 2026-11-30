// Start of the application: connects the parts and draws the first page.
import { setSessionExpiredHandler } from "./api.js";
import { session } from "./session.js";
import { render, navigate, currentLocation, loginPath, ROUTES } from "./router.js";
import { $, toast } from "./ui.js";

setSessionExpiredHandler(() => {
  session.clear();
  toast("Your session has expired. Please log in again.", "err");
  const { path } = currentLocation();
  if (ROUTES[path]?.auth) navigate(loginPath(path), { replace: true }); // come back here after login
  else render(); // a public page stays open, now as a guest
});

$("#logout").onclick = () => {
  session.clear();
  navigate("/login");
};

session.watch(render);
window.addEventListener("hashchange", render);
render();
