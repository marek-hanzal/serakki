import { readSingleLineValueFn } from "~studio/single-line-text/fn/readSingleLineValueFn";
import type { RuntimeInspectionSchema } from "~studio/studio-board/schema/RuntimeInspectionSchema";

export const formatRuntimeInspectionFn = (value: RuntimeInspectionSchema.Type): string => {
	const lines = [
		`Item ${readSingleLineValueFn(value.item.id)}; definition ${readSingleLineValueFn(value.item.itemUid)}; revision ${readSingleLineValueFn(value.item.revision)}.`,
	];
	if (value.position !== undefined)
		lines.push(
			`Position: Space ${readSingleLineValueFn(value.position.space)}, x=${value.position.position.x}, y=${value.position.position.y}.`,
		);
	if (value.counters !== undefined) {
		const counters = Object.entries(value.counters);
		lines.push(counters.length === 0 ? "Counters: none." : "Counters:");
		for (const [uid, counter] of counters)
			lines.push(
				`- ${readSingleLineValueFn(uid)}: ${counter.value} (min ${counter.min ?? "unbounded"}, max ${counter.max ?? "unbounded"}).`,
			);
	}
	if (value.jobs !== undefined) {
		lines.push(
			value.jobs.length === 0 ? "Jobs owned by this item: none." : "Jobs owned by this item:",
		);
		for (const job of value.jobs)
			lines.push(
				`- ${readSingleLineValueFn(job.id)}: Line ${readSingleLineValueFn(job.productionUid)}, remaining ${job.remainingMs} ms / ${job.durationMs} ms; owner ${readSingleLineValueFn(job.ownerItemId)}.`,
			);
	}
	return lines.join("\n");
};
