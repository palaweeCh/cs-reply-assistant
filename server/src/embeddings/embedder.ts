export const EMBEDDER_NAMES = ["e5-small", "bge-m3"] as const;
export type EmbedderName = (typeof EMBEDDER_NAMES)[number];

/** Turns text into unit-length vectors. Queries and passages may be encoded differently. */
export interface Embedder {
  readonly name: EmbedderName;
  readonly dimensions: number;
  embedQuery(text: string): Promise<number[]>;
  embedPassages(texts: string[]): Promise<number[][]>;
}

export interface EmbedderSpec {
  modelId: string;
  dimensions: number;
  pooling: "mean" | "cls";
  queryPrefix: string;
  passagePrefix: string;
}

/** The local ONNX models this project supports (cached in MODEL_CACHE_DIR). */
export const EMBEDDER_SPECS: Record<EmbedderName, EmbedderSpec> = {
  "e5-small": {
    modelId: "Xenova/multilingual-e5-small",
    dimensions: 384,
    pooling: "mean",
    queryPrefix: "query: ",
    passagePrefix: "passage: ",
  },
  "bge-m3": {
    modelId: "Xenova/bge-m3",
    dimensions: 1024,
    pooling: "cls",
    queryPrefix: "",
    passagePrefix: "",
  },
};

export function isEmbedderName(value: string): value is EmbedderName {
  return (EMBEDDER_NAMES as readonly string[]).includes(value);
}
