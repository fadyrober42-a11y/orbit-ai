import { z } from "zod";

export const passwordSchema = z.string().min(10, "Use at least 10 characters").refine(
  (password) => new TextEncoder().encode(password).length <= 72,
  "Use 72 bytes or fewer. Some characters use more than one byte.",
);
