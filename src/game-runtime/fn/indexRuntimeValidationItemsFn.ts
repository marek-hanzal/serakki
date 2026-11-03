import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeValidationItems } from "~/game-runtime/type/RuntimeValidationItems";
import type { IdSchema } from "~/game-value/schema/IdSchema";

/** Share identity preparation and ordered cohorts between the candidate's production checks. */
export const indexRuntimeValidationItemsFn = (
	runtime: RuntimeSchema.Type,
): RuntimeValidationItems => {
	let byId =
		runtime.jobs.length > 0 || runtime.jobQueue.length > 0
			? new Map<IdSchema.Type, RuntimeItemSchema.Type>()
			: undefined;
	const inputs: RuntimeItemSchema.Type[] = [];
	const outboundDeliveries: RuntimeItemSchema.Type[] = [];
	const materials: RuntimeItemSchema.Type[] = [];
	for (const item of runtime.items) {
		if (byId !== undefined && !byId.has(item.id)) byId.set(item.id, item);
		const location = item.location;
		// biome-ignore lint/plugin/no-switch: Profiled whole-world validation replaces three Item index builds without per-Item matcher allocation.
		switch (location.scope) {
			case "input":
				inputs.push(item);
				break;
			case "delivery":
				if (location.phase === "outbound") outboundDeliveries.push(item);
				break;
			case "job":
			case "reserved":
				materials.push(item);
				break;
			case "board":
				break;
			default:
				return location satisfies never;
		}
	}
	// Material-only or returning-Delivery worlds need no owner lookup. Buffer/claim-only
	// candidates discover that need above, then prepare it without retaining a lazy reader.
	if (byId === undefined && (inputs.length > 0 || outboundDeliveries.length > 0)) {
		byId = new Map<IdSchema.Type, RuntimeItemSchema.Type>();
		for (const item of runtime.items) if (!byId.has(item.id)) byId.set(item.id, item);
	}
	return {
		runtime,
		byId,
		inputs,
		outboundDeliveries,
		materials,
	};
};
