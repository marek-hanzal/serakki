import type { ScenarioSchema } from "../../scenario/schema/ScenarioSchema";

/** A wall budget can settle a continuous run once every requested phase has been verified. */
export const stopFn = (
	reason: string,
	detail: string,
	cycles: number,
	scenario: Pick<ScenarioSchema.Type, "cycles" | "restoreAtCycle">,
) => {
	if (reason !== "wall-limit")
		return {
			reason,
			detail,
		};
	if (scenario.restoreAtCycle !== undefined && cycles < scenario.restoreAtCycle)
		return {
			reason: "incomplete",
			detail: "The time budget expired before the restore cycle settled.",
		};
	if (scenario.cycles !== undefined || cycles === 0)
		return {
			reason: "incomplete",
			detail: "The time budget expired before the requested cycles settled.",
		};
	return {
		reason,
		detail,
	};
};
