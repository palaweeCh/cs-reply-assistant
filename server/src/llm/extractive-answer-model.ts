import { inverseDocumentFrequency, type TermStatistics } from "../search/term-statistics.js";
import { tokenize } from "../search/tokenizer.js";
import { NO_TOKEN_USAGE, type AnswerInput, type AnswerModel, type ContextSource, type GeneratedAnswer } from "./llm.types.js";
import { orderLinesFor, type OrderLine } from "./order-intents.js";
import { MAX_REPLY_CHARS, hasInternalMarker, hasSourceMarker, inReplyVoice } from "./reply-style.js";
import { splitSentences } from "./sentences.js";

export const EXTRACTIVE_MODEL_NAME = "extractive";
/**
 * A sentence must cover at least this share of the question to be used. Each question token weighs
 * its rarity in the knowledge (IDF), so a rare topic word the sentence lacks ("ตั้งครรภ์", "ตัวแทน")
 * blocks it, while a common one (ร้าน, สินค้า) barely counts.
 */
export const MIN_QUESTION_COVERAGE = 0.6;
/** …and at least this many of them (fewer only when the question itself is shorter). */
export const MIN_MATCHED_TOKENS = 2;
/**
 * A one-letter code (the size L) weighs like a word in every document. The index never stores one,
 * so its IDF would be the top weight and "มีเสื้อสูทไซซ์ L ไหม" would be answered with another shirt's sizes.
 */
export const ONE_LETTER_CODE_WEIGHT = 1;
export const MAX_ANSWER_SENTENCES = 3;
/**
 * Extra sentences come only from the best sentence's own source and must score at least this
 * share of it, so an order fact is never mixed with a contradicting general policy.
 */
export const MIN_SHARE_OF_BEST_COVERAGE = 0.8;
/**
 * A fact of the chosen order overrides a general policy (the same rule the Claude prompt states),
 * so a sentence from the order's sections ranks above a shared sentence that covers up to this much
 * more of the question.
 */
export const ORDER_FACT_BOOST = 0.2;
/**
 * Words that say what kind of value is asked ("กี่บาท", "กี่วัน", "กี่เท่า", "ค่า…") rather than what it is about.
 * They still count toward coverage, but a sentence that shares only these with the question is not an
 * answer: "ค่าส่งต่างประเทศกี่บาท" must not be answered with another fee that only shares ค่า and บาท.
 */
export const NON_TOPIC_TOKENS: ReadonlySet<string> = new Set([
  "ค่า", "บาท", "วัน", "เดือน", "ปี", "ชั่วโมง", "นาที", "คน", "ครั้ง", "เท่า",
]);
/**
 * Follows the quoted sentences, so the CS agent can send the reply as is. There is no opening: the
 * agent is mid-conversation, and the reply starts with the answer.
 */
export const REPLY_CLOSING = "หากยังติดปัญหาตรงไหน แจ้งกลับมาได้เลยนะคะ";
const ORDER_SOURCE_PREFIX = "order:";
/** Sources whose lines are facts about the thing their title names. */
const TITLED_FACT_PREFIXES = [ORDER_SOURCE_PREFIX, "product:"];

interface ScoredSentence {
  source: ContextSource;
  sentence: string;
  matched: number;
  /** Matched question tokens that are not NON_TOPIC_TOKENS. */
  topicMatched: number;
  /** Matched question tokens found in the sentence itself, not only in its title or Q&A question. */
  ownMatched: number;
  /** Share of the question's weight (IDF) the sentence covers. */
  coverage: number;
}

export interface ExtractiveAnswerModelOptions {
  /** Knowledge-wide token statistics; without them every question token weighs the same. */
  termStatistics?: () => Promise<TermStatistics>;
}

/** A sentence quoted in the reply, wherever it was chosen from. */
type QuotedSentence = Pick<ScoredSentence, "source" | "sentence">;

/**
 * Offline answer model. With an order chosen, a question about one of that order's facts (arrival
 * date, tracking number, amount to pay, refund…) is answered from the order's own lines. Otherwise
 * it quotes the 1–3 source sentences that cover the most of the question. Either way the quotes are
 * followed by a fixed polite closing; below the coverage threshold it reports not_found.
 */
export function createExtractiveAnswerModel(options: ExtractiveAnswerModelOptions = {}): AnswerModel {
  return {
    name: EXTRACTIVE_MODEL_NAME,
    async generate(input) {
      const orderLines = orderLinesFor(input.searchText, chosenOrderLines(input));
      if (orderLines.length > 0) return answered(fittingReply(orderLines));
      const questionTokens = new Set(tokensWithCodes(input.searchText));
      if (questionTokens.size === 0) return notFound();
      const statistics = options.termStatistics ? await options.termStatistics() : null;
      const weightOf = (token: string) => {
        if (isOneLetterCode(token)) return ONE_LETTER_CODE_WEIGHT;
        return statistics ? inverseDocumentFrequency(statistics, token) : 1;
      };
      const requiredMatches = Math.min(MIN_MATCHED_TOKENS, questionTokens.size);
      const requiredTopicMatches = [...questionTokens].some((token) => !NON_TOPIC_TOKENS.has(token)) ? 1 : 0;
      const qualifying = withAskedCodes(
        input.searchText,
        scoreSentences(input, questionTokens, weightOf).filter(
          (scored) =>
            scored.matched >= requiredMatches &&
            scored.topicMatched >= requiredTopicMatches &&
            scored.coverage >= MIN_QUESTION_COVERAGE,
        ),
      );
      const best = qualifying[0];
      if (!best) return notFound();
      // Within the best source, a sentence that itself names more of the question leads: every line
      // of a product shares its title's tokens, so "สินค้าในชุด: …" must beat the price line for
      // "ในเซ็ตมีอะไรบ้าง".
      const fromBest = qualifying
        .filter((scored) => scored.source.id === best.source.id && isCloseToBest(scored, best))
        .sort((left, right) => rankScore(right) - rankScore(left) || right.ownMatched - left.ownMatched);
      return answered(fittingReply(fromBest.slice(0, MAX_ANSWER_SENTENCES)));
    },
  };
}

function answered(picked: QuotedSentence[]): GeneratedAnswer {
  return {
    status: "answered",
    answer: replyOf(picked),
    citations: picked.map((quoted) => ({ sourceId: quoted.source.id, quote: quoted.sentence })),
    model: EXTRACTIVE_MODEL_NAME,
    usage: NO_TOKEN_USAGE,
    refused: false,
  };
}

/** The quotable lines of the chosen order's sections (none when no order was chosen). */
function chosenOrderLines(input: AnswerInput): OrderLine[] {
  return input.sources
    .filter((source) => source.sourceRef.startsWith(ORDER_SOURCE_PREFIX))
    .flatMap((source) => candidateSentences(source).map((candidate) => ({ source, sentence: candidate.sentence })));
}

// A size or code a text names ("ไซซ์ L", "XL", "A4"): letters, maybe with digits, standing alone.
const ASKED_CODE = /(?<![A-Za-z0-9])(?=[0-9]*[A-Z])[A-Z0-9]{1,3}(?![A-Za-z0-9])/g;

/**
 * A text's search tokens plus the codes it names, in lower case like the tokens. tokenize() drops
 * one-letter words, so without the codes "มีเสื้อขนาด L" could never match the line "L 44/30".
 */
function tokensWithCodes(text: string): string[] {
  return [...tokenize(text), ...(text.match(ASKED_CODE) ?? []).map((code) => code.toLowerCase())];
}

/** tokenize() keeps no one-letter word, so a one-letter token is always a code such as the size L. */
function isOneLetterCode(token: string): boolean {
  return token.length === 1;
}

/**
 * When the question names a code such as a size, only sentences that name it too: the size chart
 * line with "L 44/30", not a sentence about sizes M and S. Unchanged when no sentence names it.
 */
function withAskedCodes(question: string, qualifying: ScoredSentence[]): ScoredSentence[] {
  const codes = question.match(ASKED_CODE) ?? [];
  if (codes.length === 0) return qualifying;
  const naming = qualifying.filter((scored) =>
    codes.every((code) => new RegExp(`(?<![A-Za-z0-9])${code}(?![A-Za-z0-9])`).test(scored.sentence)),
  );
  return naming.length > 0 ? naming : qualifying;
}

/** Q&A documents (FAQ, approved chats) are written as "คำถาม: …" then "คำตอบ: …" lines. */
const QA_QUESTION_LABEL = "คำถาม:";
const QA_ANSWER_LABEL = "คำตอบ:";

interface CandidateSentence {
  sentence: string;
  /** The sentence's own tokens plus its context's (title, Q&A question). */
  tokens: Set<string>;
  ownTokens: Set<string>;
}

/**
 * The quotable sentences of a source. In a Q&A document the question line is never quoted;
 * its tokens count toward every answer sentence instead, so a matching question yields its answer.
 * The lines of an order section or a product are short facts about what the title names
 * ("คำสั่งซื้อ … › การจัดส่ง", "สินค้า › ครัว › แก้วเซรามิก…"), so the title's tokens count toward
 * each line the same way: "ค่าจัดส่งของคำสั่งซื้อนี้" matches "ค่าจัดส่ง: 40 บาท", and "แก้วเซรามิกเข้า
 * ไมโครเวฟได้ไหม" matches the cup's "ใช้กับไมโครเวฟได้ …".
 * Sentences meant for CS only (internal channels, priority codes, source talk) are never quoted
 * to a customer.
 */
function candidateSentences(source: ContextSource): CandidateSentence[] {
  const sentences = splitSentences(source.text).filter((sentence) => sentence !== source.title);
  const qaQuestion = sentences.find((sentence) => sentence.startsWith(QA_QUESTION_LABEL));
  const contextTokens = [
    ...(qaQuestion ? tokensWithCodes(qaQuestion) : []),
    ...(TITLED_FACT_PREFIXES.some((prefix) => source.sourceRef.startsWith(prefix)) ? tokensWithCodes(source.title) : []),
  ];
  return sentences
    .filter((sentence) => !sentence.startsWith(QA_QUESTION_LABEL))
    .map((sentence) => {
      const text = sentence.startsWith(QA_ANSWER_LABEL) ? sentence.slice(QA_ANSWER_LABEL.length).trim() : sentence;
      const ownTokens = new Set(tokensWithCodes(text));
      return { sentence: text, tokens: new Set([...ownTokens, ...contextTokens]), ownTokens };
    })
    .filter(
      (candidate) => candidate.sentence !== "" && !hasInternalMarker(candidate.sentence) && !hasSourceMarker(candidate.sentence),
    );
}

/** Sentences of every source by descending rank score; ties keep source order (retrieval rank). */
function scoreSentences(input: AnswerInput, questionTokens: Set<string>, weightOf: (token: string) => number): ScoredSentence[] {
  const seen = new Set<string>();
  const scored: ScoredSentence[] = [];
  const totalWeight = [...questionTokens].reduce((sum, token) => sum + weightOf(token), 0);
  for (const source of input.sources) {
    for (const candidate of candidateSentences(source)) {
      if (seen.has(candidate.sentence)) continue;
      seen.add(candidate.sentence);
      const matchedTokens = [...questionTokens].filter((token) => candidate.tokens.has(token));
      scored.push({
        source,
        sentence: candidate.sentence,
        matched: matchedTokens.length,
        topicMatched: matchedTokens.filter((token) => !NON_TOPIC_TOKENS.has(token)).length,
        ownMatched: matchedTokens.filter((token) => candidate.ownTokens.has(token)).length,
        coverage: matchedTokens.reduce((sum, token) => sum + weightOf(token), 0) / totalWeight,
      });
    }
  }
  return scored.sort((left, right) => rankScore(right) - rankScore(left));
}

/** Coverage, raised by ORDER_FACT_BOOST for the chosen order's own sections. */
function rankScore(scored: ScoredSentence): number {
  return scored.coverage + (scored.source.sourceRef.startsWith(ORDER_SOURCE_PREFIX) ? ORDER_FACT_BOOST : 0);
}

/**
 * The reply: the picked sentences, each in the reply's canonical voice (a chat answer written
 * by a male agent says ครับ). Citations keep the exact source text.
 */
function replyOf(picked: QuotedSentence[]): string {
  const body = picked.map((scored) => inReplyVoice(withoutMarkdownEmphasis(scored.sentence)));
  return [...body, REPLY_CLOSING].join(" ");
}

/** The leading sentences whose reply stays within MAX_REPLY_CHARS; always at least the best one. */
function fittingReply<Quoted extends QuotedSentence>(picked: Quoted[]): Quoted[] {
  let count = picked.length;
  while (count > 1 && replyOf(picked.slice(0, count)).length > MAX_REPLY_CHARS) count -= 1;
  return picked.slice(0, count);
}

/** The answer is plain text; quotes keep the source's exact characters. */
function withoutMarkdownEmphasis(sentence: string): string {
  return sentence.replace(/\*\*|__/g, "");
}

function isCloseToBest(scored: ScoredSentence, best: ScoredSentence): boolean {
  return rankScore(scored) >= rankScore(best) * MIN_SHARE_OF_BEST_COVERAGE;
}

function notFound(): GeneratedAnswer {
  return { status: "not_found", answer: "", citations: [], model: EXTRACTIVE_MODEL_NAME, usage: NO_TOKEN_USAGE, refused: false };
}
