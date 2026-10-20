import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { LocationScopeEnumSchema } from "~/item-location/schema/LocationScopeEnumSchema";

export namespace readJobRunnableSnapshotFn {
	export interface Result {
		readonly runtime: RuntimeSchema.Type;
		readonly itemsById: ReadonlyMap<IdSchema.Type, RuntimeItemSchema.Type>;
		readonly terminalOwnerIds: ReadonlySet<IdSchema.Type>;
		readonly expiredMaterialJobIds: ReadonlySet<IdSchema.Type>;
	}
}

export const readJobRunnableSnapshotFn = (
	runtime: RuntimeSchema.Type,
): readJobRunnableSnapshotFn.Result => {
	const itemsById = new Map<IdSchema.Type, RuntimeItemSchema.Type>();
	const terminalOwnerIds = new Set<IdSchema.Type>();
	const expiredMaterialJobIds = new Set<IdSchema.Type>();
	for (const item of runtime.items) {
		if (!itemsById.has(item.id)) itemsById.set(item.id, item);
		if (item.location.scope === LocationScopeEnumSchema.enum.Terminal)
			terminalOwnerIds.add(item.id);
		if (
			item.schedule?.remainingDurationMs === 0 &&
			(item.location.scope === LocationScopeEnumSchema.enum.Job ||
				item.location.scope === LocationScopeEnumSchema.enum.Reserved)
		)
			expiredMaterialJobIds.add(item.location.jobId);
	}
	return {
		runtime,
		itemsById,
		terminalOwnerIds,
		expiredMaterialJobIds,
	};
};
