const names = new Intl.DisplayNames("en", { type: "language", fallback: "code" });

/**
 * The common English name of an ISO 639 code, or failing that the name on record, or the text as it is.
 * Without the years that some carry, as in "Old English (ca. 450-1100)".
 */
export function languageName(code: string, onRecord?: string): string {
  const common = /^[a-z]{2,3}$/.test(code) ? names.of(code)! : onRecord ?? code;
  // For a code it has no name for, a browser gives the code back, or its shorter form: "os" for "oss"
  return (/^[a-z]{2,3}$/.test(common) ? onRecord ?? code : common).replace(/ \((?:ca\. )?\d.*\)$/, "");
}
