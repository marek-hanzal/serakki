import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import type { BoardLineStatusSchema } from "~/studio-board/schema/BoardLineStatusSchema";

/** Human and machine status share one projection; text adds no admission decisions. */
export const formatBoardLineStatusFn = (status: BoardLineStatusSchema.Type): string => {
	const selected = status.lines.find(
		(line) =>
			status.defaultProductionUid !== null &&
			line.executionUid ===
				readLineExecutionUidFn({
					type: "production",
					uid: status.defaultProductionUid,
				}),
	);
	const output = [
		`Item: ${status.title} [definition:${status.itemUid}; instance:${status.ownerItemId}]`,
		`Board: Space ${status.location.space} (${status.location.position.x}, ${status.location.position.y})`,
		`Default manual line: ${selected === undefined ? "none" : `${selected.title} [${selected.executionUid}]`}`,
	];
	if (status.queue === null)
		return [
			...output,
			"No manual production lines.",
		].join("\n");
	output.push(
		`Queue: ${status.queue.used}/${status.queue.capacity} slots used (${status.jobs.length} active Jobs, ${status.requests.length} pending requests).`,
		"Active jobs:",
	);
	if (status.jobs.length === 0) output.push("  none.");
	for (const job of status.jobs)
		output.push(
			`  - Job ${job.jobId}; owner: ${status.ownerItemId}; line: ${job.lineTitle ?? "title unavailable"} [${job.executionUid}].`,
			`    Work duration: ${job.durationMs} ms; work remaining: ${job.remainingMs} ms${job.remainingMs === 0 ? " (job still active; settlement not confirmed)" : ""}.`,
			`    State: ${job.status}; can continue: ${job.canContinue}; blockers: ${JSON.stringify(job.blockers)}.`,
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
			`  - Request ${request.requestId}; owner: ${status.ownerItemId}; line: ${request.lineTitle ?? "title unavailable"} [${request.executionUid}].`,
		);
	output.push("Inputs for a new start (not the committed inputs of active jobs):");
	if (status.lines.length === 0) output.push("  No manual production lines.");
	for (const line of status.lines) {
		output.push(
			`  - ${line.title} [${line.executionUid}]${selected?.executionUid === line.executionUid ? " (Default)" : ""}`,
			`    Shown: ${line.shown}; enabled: ${line.enabled}; inputs ready for a new start: ${line.inputsReady}; queue slot available: ${status.queue.available}.`,
			`    Enqueue allowed: ${line.enqueue.allowed}; blockers: ${JSON.stringify(line.enqueue.blockers)}.`,
			`    New start allowed: ${line.start.allowed}; blockers: ${JSON.stringify(line.start.blockers)}.`,
			`    Autofill source coverage for a new start: ${line.autofill.complete ? "complete" : "incomplete"}; ${line.autofill.selectedItemCount} Board source item(s) selected, ${line.autofill.missingQuantity} required material item(s) missing.`,
			`    Inputs by zero-based index: ${line.inputs.length === 0 ? "none" : JSON.stringify(line.inputs)}.`,
		);
		for (const blocker of line.ruleBlockers)
			if (blocker.hint !== undefined) output.push(`    Rule blocker: ${blocker.hint}`);
	}
	output.push("Current status only; each action rechecks the live runtime on admission.");
	return output.join("\n");
};
