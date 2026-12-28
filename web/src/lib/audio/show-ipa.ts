/** A pronunciation as it is read: the sources part every sound with a space and mark the spaces between words with "_". */
export const showIpa = (ipa: string) => ipa.replace(/\s/g, "").replace(/_+/g, " ").trim().replace(/([aeiouyæøœɑɒɔəɛɜɪʊʌɯɤɨʉ])\1/g, "$1ː");
