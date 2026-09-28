import { Effect } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { readBoardRuntimeItemByIdFx } from "~/game-runtime/fx/readBoardRuntimeItemByIdFx";
import { readLineBlockingHintFn } from "~/item-detail-read/fn/readLineBlockingHintFn";
import { readLineInputAutofillCoverageFx } from "~/production-input/fx/readLineInputAutofillCoverageFx";
import { resolveJobQueueFx } from "~/production-job/fx/resolveJobQueueFx";
import { readEffectiveLineFn } from "~/production-line/fn/readEffectiveLineFn";
import { resolveLineStartFx } from "~/production-job/fx/resolveLineStartFx";

/** Projects evaluated manual lines from one pinned live Board runtime without changing it. */
export const readBoardLineStatusTextFx = Effect.fn("readBoardLineStatusTextFx")(function* ({
	ownerItemId,
	runtime,
}: {
	readonly ownerItemId: IdSchema.Type;
	readonly runtime: RuntimeSchema.Type;
}) {
	const owner = yield* readBoardRuntimeItemByIdFx({
		itemId: ownerItemId,
		runtime,
	});
	const lines = owner.item.lines.filter((line) => line.trigger === "manual");
	const selected = readEffectiveLineFn({
		ownerItemId,
		ownerItem: owner.item,
		runtime,
	});
	const output = [
		`Item: ${owner.item.title} [template:${owner.item.uid}; instance:${ownerItemId}]`,
		`Board: Space ${owner.location.space} (${owner.location.position.x}, ${owner.location.position.y})`,
		`Default manual line: ${selected === undefined ? "none" : `${selected.title} [${selected.uid}]`}`,
	];
	if (owner.item.lines.length === 0)
		return [
			...output,
			"No manual production lines.",
		].join("\n");
	const queue = yield* resolveJobQueueFx({
		owner,
		runtime,
	});
	output.push(
		`Queue: ${queue.used}/${queue.capacity} slots used (${queue.jobs.length} active Jobs, ${queue.requests.length} pending requests).`,
		"Active jobs:",
	);
	if (queue.jobs.length === 0) output.push("  none.");
	for (const job of queue.jobs) {
		const line = owner.item.lines.find((entry) => entry.uid === job.lineUid);
		const materials = runtime.items.filter(
			(entry) =>
				(entry.location.scope === "job" || entry.location.scope === "reserved") &&
				entry.location.jobId === job.id,
		);
		const consumed = materials.filter((entry) => entry.location.scope === "job").length;
		const reserved = materials.length - consumed;
		output.push(
			`  - Job ${job.id}; owner: ${job.ownerItemId}; line: ${line?.title ?? "title unavailable"} [${job.lineUid}].`,
			`    Work duration: ${job.durationMs} ms; work remaining: ${job.remainingMs} ms${job.remainingMs === 0 ? " (job still active; settlement not confirmed)" : ""}.`,
			`    Committed material roots: ${materials.length} (${consumed} consumed, ${reserved} reserved).`,
		);
	}
	if (queue.jobs.length > 0)
		output.push(
			"Material counts summarize committed roots; use runtime_snapshot for exact material identities.",
		);
	output.push("Pending requests (accepted intent, not active jobs or committed materials):");
	if (queue.requests.length === 0) output.push("  none.");
	for (const request of queue.requests) {
		const line = owner.item.lines.find((entry) => entry.uid === request.lineUid);
		output.push(
			`  - Request ${request.id}; owner: ${request.ownerItemId}; line: ${line?.title ?? "title unavailable"} [${request.lineUid}].`,
		);
	}
	output.push("Inputs for a new start (not the committed inputs of active jobs):");
	if (lines.length === 0) output.push("  No manual production lines.");
	for (const line of lines) {
		const start = yield* resolveLineStartFx({
			ownerItemId,
			lineUid: line.uid,
			runtime,
		});
		const coverage = yield* readLineInputAutofillCoverageFx({
			ownerItemId,
			lineUid: line.uid,
			runtime,
		});
		const hint = readLineBlockingHintFn({
			line,
			rules: start.run.rules,
		});
		const inputsReady = start.run.input.every(({ resolution }) => resolution.ready);
		output.push(
			`  - ${line.title} [${line.uid}]${selected?.uid === line.uid ? " (Default)" : ""}`,
			`    Shown: ${start.run.show}; enabled: ${start.run.enable}; inputs ready for a new start: ${inputsReady}; queue slot available: ${start.queue.available}.`,
			`    Autofill source coverage for a new start: ${coverage.type}; ${coverage.plan.entry.length} Board source item(s) selected, ${coverage.plan.remainingMissingQuantity} required material item(s) missing.`,
			`    Inputs by zero-based index: ${line.input.length === 0 ? "none" : line.input.map((input, index) => `${index}=${JSON.stringify(input)}`).join("; ")}.`,
		);
		if (hint !== undefined) output.push(`    Rule blocker: ${hint}`);
	}
	output.push("Current status only; each action rechecks the live runtime on admission.");
	return output.join("\n");
});
