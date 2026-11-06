import { readSingleLineValueFn } from "~/game-config-diagnostic/fn/readSingleLineValueFn";
import { escapeJsonLineSeparatorsFn } from "~/game-config-diagnostic/fn/escapeJsonLineSeparatorsFn";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import type { BoardLineStatusSchema } from "~/studio-board/schema/BoardLineStatusSchema";

/** Human and machine status share one projection; text adds no admission decisions. */
export const formatBoardLineStatusFn = (status: BoardLineStatusSchema.Type): string => {
	const selected = status.lines.find(
		(line) =>
			status.defaultProductionUid !== null &&
			line.executionUid ===
				readItemLineUseUidFn({
					type: "production",
					uid: status.defaultProductionUid,
				}),
	);
	const output = [
		`Item: ${readSingleLineValueFn(status.title)} [definition:${readSingleLineValueFn(status.itemUid)}; instance:${readSingleLineValueFn(status.ownerItemId)}]`,
		`Board: Space ${readSingleLineValueFn(status.location.space)} (${status.location.position.x}, ${status.location.position.y})`,
		`Default manual line: ${selected === undefined ? "none" : `${readSingleLineValueFn(selected.title)} [${readSingleLineValueFn(selected.executionUid)}]`}`,
	];
	if (status.queue === null) output.push("No manual production lines.");
	else
		output.push(
			`Queue: ${status.queue.used}/${status.queue.capacity} slots used (${status.jobs.length} active Jobs, ${status.requests.length} pending requests).`,
		);
	output.push("Active jobs:");
	if (status.jobs.length === 0) output.push("  none.");
	for (const job of status.jobs)
		output.push(
			`  - Job ${readSingleLineValueFn(job.jobId)}; owner: ${readSingleLineValueFn(status.ownerItemId)}; line: ${readSingleLineValueFn(job.lineTitle ?? "title unavailable")} [${readSingleLineValueFn(job.executionUid)}].`,
			`    Work duration: ${job.durationMs} ms; work remaining: ${job.remainingMs} ms${job.remainingMs === 0 ? " (job still active; settlement not confirmed)" : ""}.`,
			`    State: ${job.status}; can continue: ${job.canContinue}; blockers: ${escapeJsonLineSeparatorsFn(JSON.stringify(job.blockers))}.`,
			`    Committed material roots: ${job.materials.consumed + job.materials.reserved} (${job.materials.consumed} consumed, ${job.materials.reserved} reserved).`,
		);
	if (status.jobs.length > 0)
		output.push(
			"Material counts summarize committed roots; use runtime_snapshot for exact material identities.",
		);
	output.push("Pending requests (accepted intent, not active jobs or committed materials):");
	if (status.requests.length === 0) output.push("  none.");
	for (const request of status.requests)
		output.push(
			`  - Request ${readSingleLineValueFn(request.requestId)}; owner: ${readSingleLineValueFn(status.ownerItemId)}; line: ${readSingleLineValueFn(request.lineTitle ?? "title unavailable")} [${readSingleLineValueFn(request.executionUid)}].`,
		);
	output.push("Inputs for a new start (not the committed inputs of active jobs):");
	if (status.lines.length === 0) output.push("  No manual production lines.");
	for (const line of status.lines) {
		output.push(
			`  - ${readSingleLineValueFn(line.title)} [${readSingleLineValueFn(line.executionUid)}]${selected?.executionUid === line.executionUid ? " (Default)" : ""}`,
			`    Shown: ${line.shown}; enabled: ${line.enabled}; inputs ready for a new start: ${line.inputsReady}; queue slot available: ${status.queue?.available === true}.`,
			`    Enqueue allowed: ${line.enqueue.allowed}; blockers: ${escapeJsonLineSeparatorsFn(JSON.stringify(line.enqueue.blockers))}.`,
			`    New start allowed: ${line.start.allowed}; blockers: ${escapeJsonLineSeparatorsFn(JSON.stringify(line.start.blockers))}.`,
			`    Autofill source coverage for a new start: ${line.autofill.complete ? "complete" : "incomplete"}; ${line.autofill.selectedItemCount} Board source item(s) selected, ${line.autofill.missingQuantity} required material item(s) missing.`,
			`    Inputs by zero-based index: ${line.inputs.length === 0 ? "none" : escapeJsonLineSeparatorsFn(JSON.stringify(line.inputs))}.`,
		);
		for (const blocker of line.ruleBlockers)
			if (blocker.hint !== undefined)
				output.push(`    Rule blocker: ${readSingleLineValueFn(blocker.hint)}`);
	}
	output.push("Current status only; each action rechecks the live runtime on admission.");
	return output.join("\n");
};
