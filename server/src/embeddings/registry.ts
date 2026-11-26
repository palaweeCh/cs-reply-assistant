import type { Embedder, EmbedderName } from "./embedder.js";
import { createLocalEmbedder } from "./local-embedder.js";

/** Hands out one embedder instance per name so each model is loaded once per process. */
export interface EmbedderRegistry {
  get(name: EmbedderName): Embedder;
}

export function createLocalEmbedderRegistry(modelCacheDir: string): EmbedderRegistry {
  const instances = new Map<EmbedderName, Embedder>();
  return {
    get(name) {
      let embedder = instances.get(name);
      if (!embedder) {
        embedder = createLocalEmbedder(name, modelCacheDir);
        instances.set(name, embedder);
      }
      return embedder;
    },
  };
}

/** A registry over prebuilt embedders (tests, scripts). Unknown names throw. */
export function createStaticEmbedderRegistry(embedders: Embedder[]): EmbedderRegistry {
  const byName = new Map(embedders.map((embedder) => [embedder.name, embedder]));
  return {
    get(name) {
      const embedder = byName.get(name);
      if (!embedder) throw new Error(`Embedder ${name} is not available`);
      return embedder;
    },
  };
}
