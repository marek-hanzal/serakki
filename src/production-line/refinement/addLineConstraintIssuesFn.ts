import type { z } from "zod";
import { LineTriggerEnumSchema } from "~/production-line/schema/LineTriggerEnumSchema";
import type { TerminationCauseSchema } from "~/item-terminal/schema/TerminationCauseSchema";

/** Zod invokes this shared callback to append the exact Line constraint issues. */
export const addLineConstraintIssuesFn = (
	line: {
		trigger: LineTriggerEnumSchema.Type;
		terminationCause?: TerminationCauseSchema.Type;
		default: boolean;
	},
	context: z.RefinementCtx,
): void => {
	if ((line.trigger === "item-termination") !== (line.terminationCause !== undefined))
		context.addIssue({
			code: "custom",
			path: [
				"terminationCause",
			],
			message: "Termination lines require a cause; other lines cannot have one.",
		});
	if (line.trigger !== LineTriggerEnumSchema.enum.manual && line.default)
		context.addIssue({
			code: "custom",
			path: [
				"default",
			],
			message: "Only a manual line can be Default.",
		});
};
