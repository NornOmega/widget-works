# Widget Works

A cosy idle factory game. Plain HTML, no build step: the whole game is `www/index.html`.

## How updates work
Push to `main` → GitHub Actions deploys `www/` to GitHub Pages in about a minute →
every player (browser, home-screen app, or store app) gets it the next time they open the game.
Saves live on each phone and are kept across updates.

## One-time setup

### 1. Host it on GitHub Pages (free)
1. Push this repo to GitHub (e.g. `your-name/widget-works`).
2. On GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. The game is live at `https://your-name.github.io/widget-works/`.

Friends can install it straight away: open the link, then
**iPhone:** Safari → Share → Add to Home Screen. **Android:** Chrome → ⋮ → Install app.

### 2. Turn on the friends board (Firebase, free tier)
1. Create a project at console.firebase.google.com (Analytics not needed).
2. **Build → Authentication → Get started → Sign-in method → Anonymous → Enable.**
3. **Build → Firestore Database → Create database** (production mode).
4. **Firestore → Rules:** paste the contents of `firestore.rules` and publish.
5. **Project settings → Your apps → Web (</>)**: register an app and copy the config object
   into `www/config.js`. (These keys are meant to be public; the rules above are what protect the data.)
6. **Authentication → Settings → Authorized domains:** add `your-name.github.io`.

Players pick a factory name in the League tab. Everyone who plays shows up on the board.

### 3. Optional: App Store / Play Store test builds (Capacitor)
The native app is a thin shell that loads the GitHub Pages site, so game updates never need store review.
1. Set `server.url` in `capacitor.config.json` to your Pages URL.
2. `npm install`, then `npx cap add ios` and/or `npx cap add android`.
3. **iPhone (needs a Mac with Xcode + Apple Developer account, $99/yr):** `npm run ios` → in Xcode
   set your team, Product → Archive → upload to TestFlight, then invite testers by email.
4. **Android (Android Studio + Play Console, $25 once):** `npm run android` → Build → Generate Signed
   Bundle → upload to Play Console → Testing → Internal testing, add testers' emails.
Re-run steps 3–4 only when the app shell itself changes (icon, name, plugins).
