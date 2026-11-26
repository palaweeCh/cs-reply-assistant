import { env, pipeline, type FeatureExtractionPipeline } from "@huggingface/transformers";
import { EMBEDDER_SPECS, type Embedder, type EmbedderName } from "./embedder.js";

const PASSAGE_BATCH_SIZE = 16;

/** transformers.js embedder over a cached ONNX model. The model loads lazily on first use, once. */
export function createLocalEmbedder(name: EmbedderName, modelCacheDir: string): Embedder {
  const spec = EMBEDDER_SPECS[name];
  let extractor: Promise<FeatureExtractionPipeline> | null = null;

  function loadExtractor(): Promise<FeatureExtractionPipeline> {
    if (!extractor) {
      env.cacheDir = modelCacheDir;
      // Models are pre-downloaded; never reach the network at runtime.
      env.allowRemoteModels = false;
      extractor = pipeline("feature-extraction", spec.modelId, { dtype: "q8" });
      // A failed load must not poison later calls.
      extractor.catch(() => {
        extractor = null;
      });
    }
    return extractor;
  }

  async function embed(texts: string[]): Promise<number[][]> {
    const model = await loadExtractor();
    const output = await model(texts, { pooling: spec.pooling, normalize: true });
    return output.tolist() as number[][];
  }

  return {
    name,
    dimensions: spec.dimensions,
    async embedQuery(text) {
      const [vector] = await embed([spec.queryPrefix + text]);
      if (!vector) throw new Error(`${name} returned no vector`);
      return vector;
    },
    async embedPassages(texts) {
      const vectors: number[][] = [];
      for (let start = 0; start < texts.length; start += PASSAGE_BATCH_SIZE) {
        const batch = texts.slice(start, start + PASSAGE_BATCH_SIZE).map((text) => spec.passagePrefix + text);
        vectors.push(...(await embed(batch)));
      }
      return vectors;
    },
  };
}
