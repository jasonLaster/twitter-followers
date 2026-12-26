// Collect the accounts you follow, or that follow you, from x.com in a logged-in browser tab.
//
// 1. Open https://x.com/<you>/following or https://x.com/<you>/followers while signed in.
// 2. Run this in the page (devtools console, or an automation tool's evaluate). It picks the
//    mode from the URL, scrolls, reads each user cell, and saves progress to localStorage
//    ("__acc_following" or "__acc_followers"), so a reload resumes. If X shows
//    "Something went wrong" it waits 6 minutes and retries; if scrolling stalls it nudges.
// 3. When window.__accState.done is true, export Object.values(window.__acc) as JSON
//    (download it as a Blob) and load it with scripts/import.mjs.
(async () => {
  const mode = location.pathname.endsWith("/followers") ? "followers" : "following";
  const K = "__acc_" + mode;
  const store = (window.__acc = JSON.parse(localStorage.getItem(K) || "{}"));
  const st = (window.__accState = { mode, running: true, stall: 0, nudges: 0, errors: 0, rounds: 0, done: false });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // Only cells that prove the relationship: a "Following" button (following list) or a
  // "Follows you" badge (followers list). This skips "Who to follow" modules on both pages.
  const proves = (c) =>
    mode === "following"
      ? [...c.querySelectorAll('button,[role="button"]')].some(
          (b) => (b.innerText || "").trim() === "Following" || /^Following @/.test(b.getAttribute("aria-label") || ""),
        )
      : /(^|\n)Follows you(\n|$)/.test(c.innerText);
  const grab = () => {
    let added = 0;
    for (const c of document.querySelectorAll('[data-testid="primaryColumn"] [data-testid="UserCell"]')) {
      if (!proves(c)) continue;
      const href = [...c.querySelectorAll('a[role="link"][href^="/"]')]
        .map((x) => x.getAttribute("href"))
        .find((h) => /^\/[A-Za-z0-9_]{1,15}$/.test(h));
      if (!href) continue;
      const h = href.slice(1);
      const lines = c.innerText.split("\n").map((s) => s.trim()).filter(Boolean);
      const hi = lines.findIndex((l) => l.toLowerCase() === "@" + h.toLowerCase());
      const rest = lines
        .slice(hi + 1)
        .filter((l) => !/^(Following|Follow|Follow back|Follows you|Click to Unfollow.*)$/.test(l));
      const img = c.querySelector('img[src*="profile_images"]');
      if (!store[h.toLowerCase()]) added++;
      store[h.toLowerCase()] = {
        h,
        name: lines[0] || h,
        bio: rest.join(" ").replace(/\s+/g, " ").trim(),
        av: img ? img.src : "",
        pos: store[h.toLowerCase()]?.pos ?? Object.keys(store).length,
      };
    }
    return added;
  };
  while (st.running) {
    const added = grab();
    st.rounds++;
    st.stall = added === 0 ? st.stall + 1 : 0;
    if (/Something went wrong/i.test(document.querySelector('[data-testid="primaryColumn"]')?.innerText || "")) {
      st.errors++;
      await sleep(360000);
      [...document.querySelectorAll("button")].find((b) => /Retry/i.test(b.innerText))?.click();
      st.stall = 0;
      continue;
    }
    if (st.rounds % 10 === 0) localStorage.setItem(K, JSON.stringify(store));
    // X sometimes stops loading silently; scrolling up and back down restarts it.
    if (st.stall > 0 && st.stall % 12 === 0 && st.nudges < 8) {
      st.nudges++;
      window.scrollBy(0, -2500);
      await sleep(2500);
      window.scrollTo(0, document.body.scrollHeight);
      await sleep(4000);
      continue;
    }
    if (st.stall >= 60) {
      st.done = true;
      st.running = false;
    }
    window.scrollBy(0, 1600);
    await sleep(1300 + Math.random() * 700);
  }
  localStorage.setItem(K, JSON.stringify(store));
})();
