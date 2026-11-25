import { z } from "zod";

const count = z.int().nonnegative();

/** The LLVM export fields used to match source spans with true and false execution counts. */
export const NativeCoverageSchema = z.object({
	data: z.array(
		z.object({
			files: z.array(
				z.object({
					filename: z.string(),
					branches: z
						.tuple(
							[
								count,
								count,
								count,
								count,
								count,
								count,
							],
							count,
						)
						.array(),
				}),
			),
		}),
	),
});
