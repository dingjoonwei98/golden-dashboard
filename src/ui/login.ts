import { localMode, supabase } from "../lib/supabase";

export function renderLogin(): string {
  return `
  <div class="login-wrap">
    <form class="login-card" id="login-form" autocomplete="on">
      <h1>Golden Chicken Rice</h1>
      <p class="sub">Private dashboard. Please log in.</p>
      ${
        supabase
          ? `
      <label for="email">Email</label>
      <input id="email" name="email" type="email" autocomplete="username" required />
      <label for="password">Password</label>
      <input id="password" name="password" type="password" autocomplete="current-password" required />
      <button class="btn btn-primary" type="submit" id="login-btn">Log in</button>`
          : localMode
            ? `
      <div class="msg msg-info"><strong>Local test mode.</strong> Supabase is not set up yet, so this
      opens the dashboard with a saved copy of your sheet. This only works on this computer while
      <code>npm run dev</code> is running. The real website will need the email + password.</div>
      <button class="btn btn-primary" type="submit" id="login-btn">Open with local test data</button>`
            : `<div class="msg msg-error">This website is not set up yet (Supabase settings are missing).</div>`
      }
      <div id="login-msg"></div>
    </form>
  </div>`;
}

export function bindLogin(onLocalEnter: () => void): void {
  const form = document.getElementById("login-form") as HTMLFormElement | null;
  const msg = document.getElementById("login-msg")!;
  const btn = document.getElementById("login-btn") as HTMLButtonElement | null;
  if (!form || !btn) return;

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    msg.innerHTML = "";
    if (!supabase) {
      if (localMode) onLocalEnter();
      return;
    }
    const email = (document.getElementById("email") as HTMLInputElement).value.trim();
    const password = (document.getElementById("password") as HTMLInputElement).value;
    btn.disabled = true;
    btn.textContent = "Checking…";
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    btn.disabled = false;
    btn.textContent = "Log in";
    if (error) {
      let text = "That email or password is not right. Please try again.";
      if (error.status === 429 || /rate|too many/i.test(error.message)) {
        text = "Too many tries. Please wait a few minutes and try again.";
      } else if (/fetch|network/i.test(error.message)) {
        text = "Could not reach the login server. Check your internet connection.";
      }
      msg.innerHTML = `<div class="msg msg-error">${text}</div>`;
    }
    // On success, onAuthStateChange in main.ts opens the dashboard.
  });
}
