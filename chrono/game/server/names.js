// Names other players will see: no slurs, hate or sexual-violence terms, and none of the
// two or three worst swear words. Shared by the server (which enforces it) and the phone
// (which says so before sending).
//
// A name is first put in a plain form: lower case, accents off, look-alike letters
// (Cyrillic, Greek) and number-for-letter swaps (n1gg3r, @, $) undone. Then:
//  - ANYWHERE: patterns that are offensive inside any name and occur in no ordinary word.
//  - WORDS: short terms that are also parts of ordinary names (Spicer, Nazir, Nazish,
//    Japp), so they count only as a whole word, or as the whole name run together.
// The aim is to stop the obvious and the lightly disguised without catching real names
// (Scunthorpe, Niger, Dickens). It is not a full moderation system; the host can always
// leave a room.

const LOOKALIKE = {
  "0": "o", "1": "i", "!": "i", "|": "i", "¡": "i", "3": "e", "€": "e", "4": "a", "@": "a",
  "5": "s", "$": "s", "7": "t", "+": "t", "8": "b", "9": "g", "6": "g", "2": "z",
  // Cyrillic and Greek letters that look Latin
  "а": "a", "в": "b", "е": "e", "ё": "e", "к": "k", "м": "m", "н": "h", "о": "o", "р": "p",
  "с": "c", "т": "t", "у": "y", "х": "x", "і": "i", "ј": "j", "ѕ": "s", "ԁ": "d", "ɡ": "g",
  "α": "a", "β": "b", "ε": "e", "ι": "i", "κ": "k", "ν": "v", "ο": "o", "ρ": "p", "τ": "t", "υ": "u", "χ": "x",
};

/** Lower case, no accents, look-alikes and digits read as the letters they stand for. */
export function plainForm(name) {
  return [...String(name ?? "").normalize("NFKD").replace(/\p{M}+/gu, "").toLowerCase()]
    .map((ch) => LOOKALIKE[ch] ?? ch)
    .join("");
}

// Offensive wherever they appear, once spaces and punctuation are removed.
const ANYWHERE = [
  /n+i+g+g+/,                         // the n-word, all spellings
  /f+a+g+o+t|f+a+g+g+/,               // homophobic slur
  /wetback|towelhead|raghead|jungle?bunn|porchmonk|chingchong|zipperhead/,
  /tranny|shemale/,
  /k+k+k/, /heilhitler|siegheil|hitlerdid|whitepower|whitepride|gasthe|holohoax|sixmillionwasnt/,
  /(kill|gas|hang|lynch|shoot|hate)(all|the)?(jew|black|gay|muslim|mexican|asian|arab|white|trann)/,
  /(^|[^e])rapist|rapeher|rapehim|rapeyou|molest|pedophil|paedophil|childporn/,   // not "therapist"
  /f+u+c+k|motherf/,
  /(^|[^s])c+u+n+t/,                  // not Scunthorpe
  /retard/,
];

// Offensive as a word, but also inside ordinary names: matched as a whole word only.
const WORDS = new Set([
  "kike", "kikes", "kyke", "spic", "spics", "spick", "chink", "chinks", "gook", "gooks", "coon", "coons",
  "wop", "wops", "paki", "pakis", "jap", "japs", "dago", "darkie", "darky", "golliwog", "gyppo", "pikey",
  "squaw", "redskin", "redskins", "abo", "abbo", "nazi", "nazis", "hitler", "adolfhitler", "rape", "raped",
  "rapes", "pedo", "pedos", "paedo", "nonce", "whore", "slut", "fag", "fags",
]);

/** Why a name can't be used, or null if it can. */
export function nameProblem(name) {
  const raw = String(name ?? "").trim().toLowerCase();
  if (!raw) return null;
  if (/(^|\D)(1488|14\/88|14 88)(\D|$)/.test(raw)) return "Please choose a different name.";
  const plain = plainForm(raw);
  const squashed = plain.replace(/[^a-z]/g, "");
  const words = plain.split(/[^a-z]+/).filter(Boolean);
  if (ANYWHERE.some((re) => re.test(squashed))) return "Please choose a different name.";
  if (WORDS.has(squashed) || words.some((w) => WORDS.has(w))) return "Please choose a different name.";
  // Run-together words: "hitlerfan", "redskinsrule" (longer terms only, so Spicer and Nazish stay fine).
  for (const w of WORDS) {
    if (w.length >= 6 && (squashed.startsWith(w) || squashed.endsWith(w))) return "Please choose a different name.";
  }
  return null;
}
