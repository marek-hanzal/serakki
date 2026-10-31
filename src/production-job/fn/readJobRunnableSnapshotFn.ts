import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

export namespace readJobRunnableSnapshotFn {
	export interface Result {
		readonly runtime: RuntimeSchema.Type;
		readonly itemsById: ReadonlyMap<IdSchema.Type, RuntimeItemSchema.Type>;
	}
}

export const readJobRunnableSnapshotFn = (
	runtime: RuntimeSchema.Type,
): readJobRunnableSnapshotFn.Result => {
	const itemsById = new Map<IdSchema.Type, RuntimeItemSchema.Type>();
	for (const item of runtime.items) {
		if (!itemsById.has(item.id)) itemsById.set(item.id, item);
	}
	return {
		runtime,
		itemsById,
	};
};
