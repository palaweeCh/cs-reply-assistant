import { z } from "zod";
import { AppError } from "../errors.js";

/** Parses request input with a zod schema; failures become 400 VALIDATION_ERROR naming the fields. */
export function parseInput<Schema extends z.ZodType>(schema: Schema, input: unknown): z.infer<Schema> {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  const fields = [
    ...new Set(
      parsed.error.issues.flatMap((issue) => {
        if (issue.code === "unrecognized_keys") return issue.keys;
        return [issue.path.length > 0 ? issue.path.join(".") : "body"];
      }),
    ),
  ];
  throw new AppError("VALIDATION_ERROR", `ข้อมูลที่ส่งมาไม่ถูกต้อง: ${fields.join(", ")}`);
}

/** For routes that take no query parameters: any parameter is an unknown field. */
export const NoQuery = z.object({}).strict();
