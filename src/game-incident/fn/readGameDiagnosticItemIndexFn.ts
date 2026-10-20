import { type RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { type RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
/** Indexes only the explicit snapshots, preserving first occurrence and snapshot precedence. */
export const readGameDiagnosticItemIndexFn = (runtimes: readonly RuntimeSchema.Type[]) => {
	const itemsById = new Map<string, RuntimeItemSchema.Type>();
	for (const runtime of runtimes) {
		for (const item of runtime.items) {
			const { id } = item;
			if (!itemsById.has(id)) itemsById.set(id, item);
		}
	}
	return itemsById;
};
