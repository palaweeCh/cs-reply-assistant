import type { SourceType } from "@cs/shared";

/** A piece of knowledge ready to index, before chunking and embedding. */
export interface SourceDocument {
  sourceRef: string;
  sourceType: SourceType;
  /** Set only for order sections. */
  orderId: string | null;
  title: string;
  content: string;
}
