import type { GameConfig } from "~/game-config/type/GameConfig";
import type { GameDiagnosticItemReferenceSchema } from "~/game-incident/schema/GameDiagnosticReferenceSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";

export namespace readGameDiagnosticItemReferenceFn {
	export interface Props {
		readonly config: GameConfig;
		readonly runtimeItemId: string | null;
		readonly itemUid?: string;
		readonly runtimeItemsById: ReadonlyMap<string, RuntimeItemSchema.Type>;
	}
}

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

/** Resolves a runtime or authored item identity to its immutable config UID. */
export const readGameDiagnosticItemReferenceFn = ({
	config,
	runtimeItemId,
	itemUid,
	runtimeItemsById,
}: readGameDiagnosticItemReferenceFn.Props): GameDiagnosticItemReferenceSchema.Type => {
	const runtimeItem = runtimeItemId === null ? undefined : runtimeItemsById.get(runtimeItemId);
	const definitionUid = runtimeItem?.item.uid ?? itemUid;
	const definition =
		definitionUid === undefined
			? undefined
			: (config.itemById.get(definitionUid) ?? runtimeItem?.item);
	return {
		runtimeItemId,
		definition:
			definition === undefined
				? null
				: {
						itemUid: definition.uid,
						title: definition.title,
					},
	};
};
