import test from "node:test";
import assert from "node:assert/strict";
import { nameProblem } from "../server/names.js";
import { cleanName } from "../server/index.js";

test("slurs and hate names are refused, however they are disguised", () => {
  for (const bad of ["nigger", "N1GG3R", "n i g g a", "n.i.g.g.a", "Niiiggaaa", "nіgga" /* Cyrillic i */,
    "faggot", "f4gg0t", "kike", "Big Spic", "chink", "Coon", "wetback", "raghead", "KKK", "kkk member",
    "Heil Hitler", "hitler", "Hitlerfan", "Nazi", "1488", "gas the jews", "kill all gays", "white power",
    "rapist", "Rape", "pedo", "tranny", "retard", "fuck", "FuckYou", "cunt", "c u n t", "Motherf"]) {
    assert.ok(nameProblem(bad), `should refuse ${bad}`);
  }
});

test("ordinary names, including the usual false alarms, are fine", () => {
  for (const ok of ["Ada", "Ada Lovelace", "Scunthorpe", "Niger", "Nigel", "Nigeria Fan", "Spicer", "Nazir",
    "Nazish", "Japp", "Hancock", "Dick", "Van Dyke", "Dickens", "Isis", "Grape", "Therapist", "Cockburn",
    "Sandnes", "Coonan", "Raccoon", "Shitake Mushroom", "Kenji", "Zoë", "José", "李明", "Ørsted", "Player 88",
    "Peacock", "Analise", "Assunta", "Kumar", "Bigg Mike"]) {
    assert.equal(nameProblem(ok), null, `should allow ${ok}`);
  }
});

test("the server refuses an offensive name before anyone sees it", () => {
  assert.throws(() => cleanName("n1gg@"), /different name/);
  assert.equal(cleanName("  Ada  "), "Ada");
});
