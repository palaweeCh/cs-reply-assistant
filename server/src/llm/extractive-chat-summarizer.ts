import type { ChatMessageView } from "@cs/shared";
import { caseDetailsIn } from "../chats/case-details.js";
import { EXTRACTIVE_MODEL_NAME } from "./extractive-answer-model.js";
import { NO_TOKEN_USAGE, type ChatSummarizer } from "./llm.types.js";
import { splitChatSentences } from "./sentences.js";

/** A sentence shorter than this is small talk ("รับทราบครับ"). */
export const MIN_SUBSTANTIVE_CHARS = 15;
/** Upper bounds that keep a candidate readable in the review queue. */
export const MAX_QUESTION_CHARS = 200;
export const MAX_ANSWER_CHARS = 600;
/** Thanks or acknowledgements up to this long are closing small talk. */
const MAX_CLOSING_CHARS = 40;
/** In a multi-line message, a first or last line this short with no particle is a salutation or signature. */
const MAX_SALUTATION_CHARS = 40;
const ENDS_WITH_PARTICLE = /(?:ครับ|ค่ะ|คะ|จ้า|จ้ะ)$/;

const PLACEHOLDER = /\[(?:ชื่อ|เบอร์โทร|เลขบัตรประชาชน|อีเมล|เลขบัญชี|ที่อยู่)\]/;
// "CS: …", "ลูกค้า: …", "(โทรเข้า) คุณ[ชื่อ] เจ้าของบัญชี … เบอร์ติดต่อกลับ [เบอร์โทร]: …": who is
// speaking, not what is said. Stripped from the whole message before it is split into sentences.
const SPEAKER_PREFIX = /^(?:\([^)]{0,20}\)[^:\n]{0,120}|CS|ลูกค้า|แอดมิน|เจ้าหน้าที่)\s*:\s*/;
// "สวัสดีครับคุณ[ชื่อ] …", "เรียนคุณ[ชื่อ] …": an opening that may share a sentence with content.
const LEADING_GREETING = /^(?:สวัสดี|เรียน)(?:ครับ|ค่ะ|คะ)?\s*(?:คุณ|นาย|นางสาว|นาง)?(?:\[ชื่อ\])?\s*/;
const CLOSING = /^(?:ขอบคุณ|ขอบใจ|รับทราบ|ยินดี|ได้เลย|โอเค)/;
const SIGN_OFF = /^(?:มีอะไร|หากมี|ถ้ามีข้อ|ถ้ามีอะไร|ยินดีให้บริการ|ขอแสดงความนับถือ|Best regards|Regards|Thanks)/;
const SUPPORT_TEAM_LINE = /^(?:ทีมดูแลลูกค้า|ฝ่ายดูแลลูกค้า|ทีมงาน|แอดมิน)/;
// "ผม …", "ดิฉัน …", "ผม [ชื่อ] จาก…": the writer introducing themselves.
const SELF_INTRODUCTION = /^(?:กระผม|ดิฉัน|ผม|หนู|ฉัน|ทางเรา|เรา)(?:\s|\[|จาก|เป็น|ชื่อ|$)/;
const POSTSCRIPT_OR_NOTE = /^(?:ป\.ล\.|\()/;
// Words that make a sentence a question.
const QUESTION_CUE =
  /ไหม|มั้ย|อย่างไร|ยังไง|ทำไม|กี่|เท่าไร|เท่าไหร่|หรือเปล่า|รึเปล่า|ตรงไหน|ที่ไหน|อะไร|เมื่อไร|เมื่อไหร่|หรือไม่|\?/;
// "หัวหน้าถามมาว่า …": the reported-speech lead-in before the actual question.
const REPORTED_QUESTION_LEAD = /^.{0,60}?(?:ถามมาว่า|ฝากถามว่า|อยากทราบว่า|สอบถามว่า|ถามว่า)\s*/;
const TRAILING_PARTICLES = /\s*(?:นะคะ|นะครับ|ครับ|ค่ะ|คะ|จ้า|จ้ะ)+$/;

/**
 * A sentence ready to quote, or null when it is small talk, a greeting, a sign-off, a
 * self-introduction, a note, or about this one case: a detail of it (an order or tracking number, a
 * date, an amount, a side remark) or any redacted personal data. Stripping a placeholder out would
 * leave a broken sentence ("ใช้เลขบัตร ได้เลย") that is still about one shopper, and the summary
 * becomes knowledge shared with every shopper. A greeting with the name ("สวัสดีครับคุณ[ชื่อ]") is
 * removed first, so the content after it is kept.
 */
function contentOf(sentence: string): string | null {
  const text = sentence.replace(LEADING_GREETING, "").trim();
  if (text === "" || SIGN_OFF.test(text) || SUPPORT_TEAM_LINE.test(text)) return null;
  if (PLACEHOLDER.test(text) || caseDetailsIn(text).length > 0) return null;
  if (SELF_INTRODUCTION.test(text) || POSTSCRIPT_OR_NOTE.test(text)) return null;
  if (CLOSING.test(text) && text.length <= MAX_CLOSING_CHARS) return null;
  return text;
}

/** "แอดมินร้าน" or a team name above a message body, or a signature below it. */
function isSalutationOrSignature(line: string): boolean {
  const text = line.trim();
  return text.length <= MAX_SALUTATION_CHARS && !ENDS_WITH_PARTICLE.test(text) && !QUESTION_CUE.test(text);
}

/** The message body: without the speaker prefix and, in a multi-line message, the salutation and signature lines. */
function bodyOf(message: ChatMessageView): string {
  const lines = message.text.replace(SPEAKER_PREFIX, "").split("\n").filter((line) => line.trim() !== "");
  if (lines.length < 2) return lines.join("\n");
  const first = isSalutationOrSignature(lines[0] ?? "") ? 1 : 0;
  const last = isSalutationOrSignature(lines.at(-1) ?? "") ? lines.length - 1 : lines.length;
  return lines.slice(first, Math.max(first, last)).join("\n");
}

/** The content sentences of one message, in order. */
function contentSentences(message: ChatMessageView): string[] {
  return splitChatSentences(bodyOf(message)).flatMap((sentence) => {
    const content = contentOf(sentence);
    return content === null ? [] : [content];
  });
}

/** Cuts at the last space before `maxChars`, so no word is broken. */
function capLength(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  const cut = text.lastIndexOf(" ", maxChars);
  return text.slice(0, cut > 0 ? cut : maxChars);
}

function asQuestion(sentence: string): string {
  return sentence.replace(REPORTED_QUESTION_LEAD, "").replace(TRAILING_PARTICLES, "");
}

/**
 * The customer's question, from the first customer message with content (later messages are
 * follow-ups): its question sentences (with a question cue), each with the statement before it
 * as context while the length allows; without a cue, its first statements. Greetings,
 * self-introductions and personal data are left out.
 */
export function questionOf(transcript: ChatMessageView[]): string {
  const customerMessages = transcript.filter((message) => message.from === "customer");
  const firstMessage = customerMessages.find((message) => contentSentences(message).length > 0);
  if (!firstMessage) return "";
  const sentences = contentSentences(firstMessage);
  if (!sentences.some((sentence) => QUESTION_CUE.test(sentence))) {
    // Nothing asked: the statements of the problem, read as the question.
    const statements = sentences.filter((sentence) => sentence.length >= MIN_SUBSTANTIVE_CHARS);
    return fitSentences(statements.map(asQuestion));
  }
  const questions = sentences.filter((sentence) => QUESTION_CUE.test(sentence)).map(asQuestion);
  const withContext = sentences.flatMap((sentence, index) => {
    if (!QUESTION_CUE.test(sentence)) return [];
    const before = sentences[index - 1];
    return before && !QUESTION_CUE.test(before) ? [before, sentence] : [sentence];
  });
  const contextual = withContext.map(asQuestion).join(" ");
  return contextual.length <= MAX_QUESTION_CHARS ? contextual : fitSentences(questions);
}

/** Whole sentences, in order, up to MAX_QUESTION_CHARS; a single longer one is cut at a word. */
function fitSentences(sentences: string[]): string {
  let text = "";
  for (const sentence of sentences) {
    const next = text === "" ? sentence : `${text} ${sentence}`;
    if (next.length > MAX_QUESTION_CHARS) return text === "" ? capLength(sentence, MAX_QUESTION_CHARS) : text;
    text = next;
  }
  return text;
}

/** The agent's substantive sentences, without greetings, thanks, sign-offs or personal data. */
export function answerOf(transcript: ChatMessageView[]): string {
  const sentences = transcript
    .filter((message) => message.from === "agent")
    .flatMap((message) => contentSentences(message))
    .filter((sentence) => sentence.length >= MIN_SUBSTANTIVE_CHARS);
  let answer = "";
  for (const sentence of sentences) {
    const next = answer === "" ? sentence : `${answer} ${sentence}`;
    if (next.length > MAX_ANSWER_CHARS && answer !== "") break;
    answer = capLength(next, MAX_ANSWER_CHARS);
  }
  return answer;
}

/** Offline summarizer: rule-based question and answer sentences picked from the redacted chat. */
export function createExtractiveChatSummarizer(): ChatSummarizer {
  return {
    name: EXTRACTIVE_MODEL_NAME,
    async summarize(transcript) {
      return {
        question: questionOf(transcript),
        answer: answerOf(transcript),
        model: EXTRACTIVE_MODEL_NAME,
        usage: NO_TOKEN_USAGE,
      };
    },
  };
}
