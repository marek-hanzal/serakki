import { z } from "zod";
import { TimerMsSchema } from "../../timer/schema/TimerMsSchema";

/** The parent enforces these limits even while the worker is inside the addon. */
export const LimitsSchema = z.strictObject({
	maxTickMs: TimerMsSchema,
	maxRequestMs: TimerMsSchema.default(30_000),
	maxRssMiB: z
		.int()
		.positive()
		.max(Math.floor(Number.MAX_SAFE_INTEGER / 2 ** 20))
		.optional(),
	maxWallMs: TimerMsSchema.optional(),
});

export type LimitsSchema = typeof LimitsSchema;
export namespace LimitsSchema {
	export type Type = z.infer<LimitsSchema>;
}
