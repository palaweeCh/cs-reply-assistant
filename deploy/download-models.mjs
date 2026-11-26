// Downloads the local embedding models into the cache dir given as argv[2].
import { env, pipeline } from "@huggingface/transformers";

env.cacheDir = process.argv[2];
for (const model of ["Xenova/multilingual-e5-small", "Xenova/bge-m3"]) {
  const extractor = await pipeline("feature-extraction", model, { dtype: "q8" });
  await extractor(["ทดสอบ"], { pooling: "mean", normalize: true });
  console.log(`cached ${model}`);
}
