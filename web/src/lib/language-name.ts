/**
 * What ISO 639 calls the languages that the corpus names by code, has no record of, and a browser may not know.
 * From the tables of ISO 639-3 and 639-5.
 */
const ISO_639: Record<string, string> = {
  // A browser calls this one "Chinese", which many others are too
  cmn: "Mandarin Chinese",
  aus: "Australian languages", ber: "Berber languages", cel: "Celtic languages", cja: "Western Cham", cjm: "Eastern Cham",
  gml: "Middle Low German", gmy: "Mycenaean Greek", har: "Harari", hbo: "Ancient Hebrew", irk: "Iraqw", juc: "Jurchen", map: "Austronesian languages",
  miz: "Coatzospan Mixtec", mro: "Mru", msc: "Sankaran Maninka", nub: "Nubian languages", nxq: "Naxi", ojp: "Old Japanese", omn: "Minoan",
  orv: "Old Russian", osc: "Oscan", osp: "Old Spanish", sio: "Siouan languages", sog: "Sogdian", top: "Papantla Totonac",
  tup: "Tupi languages", xel: "Kelo", xme: "Median", xmr: "Meroitic", xng: "Middle Mongolian", xpg: "Phrygian", xpr: "Parthian",
  xpu: "Punic", yua: "Yucatec Maya", zkt: "Khitan",
};

const names = new Intl.DisplayNames("en", { type: "language", fallback: "code" });

/**
 * The common English name of an ISO 639 code, or failing that the name on record, or the text as it is.
 * Without the years that some carry, as in "Old English (ca. 450-1100)".
 */
export function languageName(code: string, onRecord?: string): string {
  const common = /^[a-z]{2,3}$/.test(code) ? ISO_639[code] ?? names.of(code)! : onRecord ?? code;
  // For a code it has no name for, a browser gives the code back, or its shorter form: "os" for "oss"
  return (/^[a-z]{2,3}$/.test(common) ? onRecord ?? code : common).replace(/ \((?:ca\. )?\d.*\)$/, "");
}
