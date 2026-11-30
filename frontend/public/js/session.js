// Who is logged in. The ONLY file that reads or writes the token.
// The token is kept in localStorage, so a page reload doesn't log the user out.
// The user object is NOT stored: it is always loaded from the server (GET /api/me).
const KEY = "token";

const read = () => {
  try { return localStorage.getItem(KEY); } catch { return null; } // storage may be blocked
};

export const session = {
  token: read(),
  user: null, // filled from GET /api/me

  setToken(token) {
    this.token = token;
    try { localStorage.setItem(KEY, token); } catch { /* then the login lasts until a reload */ }
  },

  clear() {
    this.token = null;
    this.user = null;
    try { localStorage.removeItem(KEY); } catch { /* ignore */ }
  },

  // Calls onChange when ANOTHER tab logs in, logs out or gets a new token (password change).
  watch(onChange) {
    window.addEventListener("storage", (e) => {
      if (e.key !== KEY && e.key !== null) return;
      this.token = read();
      this.user = null;
      onChange();
    });
  },
};
