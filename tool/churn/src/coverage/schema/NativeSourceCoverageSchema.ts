import { z } from "zod";

const count = z.int().nonnegative();
const metric = z
	.object({
		count,
		covered: count,
	})
	.refine(({ count, covered }) => covered <= count);

/** Per-file counts for source mapped by the instrumented addon, including files with zero hits. */
export const NativeSourceCoverageSchema = z.object({
	data: z.array(
		z.object({
			files: z.array(
				z.object({
					filename: z.string(),
					summary: z.object({
						lines: metric,
						branches: metric,
						functions: metric,
					}),
				}),
			),
		}),
	),
});
