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
	if (lines.length === 0)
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
	);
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
		const jobs = queue.jobs.filter((job) => job.lineUid === line.uid);
		const requests = queue.requests.filter((request) => request.lineUid === line.uid);
		const inputsReady = start.run.input.every(({ resolution }) => resolution.ready);
		output.push(
			`- ${line.title} [${line.uid}]${selected?.uid === line.uid ? " (Default)" : ""}`,
			`  Shown: ${start.run.show}; enabled: ${start.run.enable}; inputs currently ready: ${inputsReady}; queue slot available: ${start.queue.available}.`,
			`  Autofill source coverage: ${coverage.type}; ${coverage.plan.entry.length} Board source item(s) selected, ${coverage.plan.remainingMissingQuantity} required material item(s) missing.`,
			`  Inputs by zero-based index: ${line.input.length === 0 ? "none" : line.input.map((input, index) => `${index}=${JSON.stringify(input)}`).join("; ")}.`,
			`  Active Job IDs: ${jobs.length === 0 ? "none" : jobs.map((job) => job.id).join(", ")}; pending request IDs: ${requests.length === 0 ? "none" : requests.map((request) => request.id).join(", ")}.`,
		);
		if (hint !== undefined) output.push(`  Rule blocker: ${hint}`);
	}
	output.push("Current status only; each action rechecks the live runtime on admission.");
	return output.join("\n");
});
