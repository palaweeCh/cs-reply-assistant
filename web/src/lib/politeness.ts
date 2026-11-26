// The server always writes the customer reply with the ค่ะ/คะ particles. A male CS agent switches them to
// ครับ before sending; this is a plain text conversion, so it must never touch words that merely contain
// the same letters (คะแนน, เคะ…).

export type Politeness = "ka" | "krab";

// No Thai word contains ค่ะ, so it converts anywhere, also when the next sentence runs on without a space
// ("ได้ค่ะหากยัง"). คะ starts real words (คะแนน, คะเน, คะนอง), so it converts only when it ends the word:
// followed by whitespace, punctuation or the end of text. Neither converts after a leading vowel (เคะ).
const KA_LONG = /(?<![เแโใไ])ค่ะ/g;
const KA_SHORT = new RegExp(String.raw`(?<![เแโใไ])คะ(?=[\s.,!?;:)\]"'”’…ๆ]|$)`, "g");

export function applyPoliteness(text: string, politeness: Politeness): string {
  if (politeness === "ka") return text;
  return text.replace(KA_LONG, "ครับ").replace(KA_SHORT, "ครับ").replaceAll("ดิฉัน", "ผม");
}
