// Firebase settings for the friends board.
// Paste the config object from Firebase console → Project settings → Your apps → Web app.
// Leave as null to run without a friends board (the rival league still works).
window.WW_FIREBASE = null;
/* Example:
window.WW_FIREBASE = {
  apiKey: "…",
  authDomain: "your-project.firebaseapp.com",
  projectId: "your-project",
  appId: "…"
};
*/

// Optional reward ads (players always choose to watch; nothing is forced).
// portal: ''            → no ads, every ad button stays hidden (default)
//         'test'        → fake 3-second ads, for trying it out
//         'crazygames'  → CrazyGames SDK (when the game is hosted on CrazyGames)
//         'poki'        → Poki SDK (when the game is hosted on Poki)
// You can also add ?ads=test to the game's address to try it without changing this file.
window.WW_ADS = { portal: '' };
