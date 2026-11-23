import type { z } from "zod";
import { readSingleLineValueFn } from "~studio/single-line-text/fn/readSingleLineValueFn";
import { escapeJsonLineSeparatorsFn } from "~studio/single-line-text/fn/escapeJsonLineSeparatorsFn";
import type { BoardLineStatusSchema } from "~/engine-worker/schema/BoardLineStatusSchema";

/** Human and machine status share one projection; text adds no admission decisions. */
export const formatBoardLineStatusFn = (status: z.infer<typeof BoardLineStatusSchema>): string => {
	const output = [
		`Item: ${readSingleLineValueFn(status.title)} [definition:${readSingleLineValueFn(status.itemUid)}; instance:${readSingleLineValueFn(status.ownerItemId)}]`,
		`Board: Space ${readSingleLineValueFn(status.location.space)} (${status.location.position.x}, ${status.location.position.y})`,
	];
	output.push("Active jobs:");
	if (status.jobs.length === 0) output.push("  none.");
	for (const job of status.jobs)
		output.push(
			`  - Job ${readSingleLineValueFn(job.jobId)}; owner: ${readSingleLineValueFn(status.ownerItemId)}; line: ${readSingleLineValueFn(job.lineTitle ?? "title unavailable")} [${readSingleLineValueFn(job.productionUid)}].`,
			`    Work duration: ${job.durationMs} ms; work remaining: ${job.remainingMs} ms${job.remainingMs === 0 ? " (job still active; settlement not confirmed)" : ""}.`,
			`    State: ${job.status}; can continue: ${job.canContinue}; blockers: ${escapeJsonLineSeparatorsFn(JSON.stringify(job.blockers))}.`,
		);
	if (status.jobs.length > 0)
		output.push("Material and Counter inputs were paid permanently at start.");
	output.push("Inputs for a new start (not the committed inputs of active jobs):");
	if (status.lines.length === 0) output.push("  No manual production lines.");
	for (const line of status.lines) {
		output.push(
			`  - ${readSingleLineValueFn(line.title)} [${readSingleLineValueFn(line.productionUid)}]`,
			`    Shown: ${line.shown}; enabled: ${line.enabled}; inputs ready for a new start: ${line.inputsReady}.`,
			`    New start allowed: ${line.start.allowed}; blockers: ${escapeJsonLineSeparatorsFn(JSON.stringify(line.start.blockers))}.`,
			`    Inputs by zero-based index: ${line.inputs.length === 0 ? "none" : escapeJsonLineSeparatorsFn(JSON.stringify(line.inputs))}.`,
		);
		for (const blocker of line.ruleBlockers)
			if (blocker.hint !== undefined)
				output.push(`    Rule blocker: ${readSingleLineValueFn(blocker.hint)}`);
	}
	output.push("Current status only; each action rechecks the live runtime on admission.");
	return output.join("\n");
};
