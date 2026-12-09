// Formatting shared by the client and its tests. No DOM here.

const NUM = new Intl.NumberFormat("en-US");

export function points(n) {
  return NUM.format(Math.round(n));
}

/** One gap in years, at the given precision ("0" years or "1" decimal). */
function years(y, decimals) {
  if (y >= 1e9) return `${trim(y / 1e9, 1)} billion years`;
  if (y >= 1e6) return `${trim(y / 1e6, 1)} million years`;
  if (y < 1) {
    const m = Math.max(1, Math.round(y * 12));
    return m === 1 ? "1 month" : `${m} months`;
  }
  if (y < 2 && decimals === 0) {
    const m = Math.round(y * 12);
    return m === 12 ? "1 year" : `${m} months`;
  }
  const v = decimals ? Math.round(y * 10) / 10 : Math.round(y);
  return `${NUM.format(v)} ${v === 1 ? "year" : "years"}`;
}

function trim(v, d) {
  return String(Math.round(v * 10 ** d) / 10 ** d);
}

/**
 * The two gaps of a question, worded so that they read as different when they are.
 * Whole years unless both round to the same number, then one decimal.
 */
export function gapPair(gapB, gapC) {
  let b = years(gapB, 0);
  let c = years(gapC, 0);
  if (b === c) {
    b = years(gapB, 1);
    c = years(gapC, 1);
  }
  return [b, c];
}

/** How much closer the right answer was. */
export function margin(gapB, gapC) {
  // Same precision as the gaps above it, so the sum reads right.
  const decimals = gapPair(gapB, gapC)[0].includes(".") ? 1 : 0;
  if (decimals === 0 && gapB >= 2 && gapC >= 2) {
    // Whole years above: the difference of what was shown, so "10 vs 5" reads "5".
    return years(Math.abs(Math.round(gapB) - Math.round(gapC)), 0);
  }
  return years(Math.abs(gapB - gapC), decimals);
}

/** The year part of a date label, for the timeline: "21 January 1924" -> "1924". */
export function shortDate(label) {
  const m = String(label).match(/((?:c\. )?[\d.,]+(?: (?:million|billion))?(?: years ago| BCE| CE)?)(?: \(O\.S\.\))?$/);
  if (!m) return label;
  return m[1].replace(/ years ago$/, " ya").replace(/^c\. /, "c. ");
}

export function ordinal(n) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export function seconds(ms) {
  return (ms / 1000).toFixed(1).replace(/\.0$/, "") + " s";
}

/** Card heading as a sentence: "Death of" + "Albert Einstein". */
/** "The Great Pyramid of Giza", or "the …" mid-sentence. */
export function subjectText(card, start = true) {
  const name = card.subject ?? card.title ?? "";
  // "emoji" opens a card as "Emoji"; "eBay" and "iPhone" keep their own casing.
  if (!card.the) return start && /^[a-z][^A-Z]/.test(name) ? name[0].toUpperCase() + name.slice(1) : name;
  return `${start ? "The" : "the"} ${name}`;
}

/** The whole card as one clause: "the Great Pyramid of Giza was built". */
export function cardText(card, start = true) {
  const subj = subjectText(card, start);
  return card.predicate ? `${subj} ${card.predicate}` : subj;
}
