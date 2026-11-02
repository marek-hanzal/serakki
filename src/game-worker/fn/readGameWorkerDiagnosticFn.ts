import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { readRuntimeSnapshotFn } from "~/studio-board/fn/readRuntimeSnapshotFn";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";

const readDiagnosticItemFn = ({ item, ...state }: RuntimeItemSchema.Type) => ({
	...state,
	itemUid: item.uid,
});

/** Explicit diagnostic reads retain ownership and transient tokens, never hydrated definitions. */
export const readGameWorkerDiagnosticFn = (
	runtime: RuntimeSchema.Type,
	focus: Extract<
		GameWorkerProtocolSchema.Operation,
		{
			op: "studio.inspectState";
		}
	>["payload"]["focus"],
): GameWorkerProtocolSchema.Diagnostic => {
	if (focus.kind === "world")
		return {
			kind: "world",
			value: {
				...fromRuntimeFn({
					runtime,
				}),
				items: runtime.items.map(readDiagnosticItemFn),
			},
		};
	const closure = readRuntimeSnapshotFn(runtime, focus.itemId);
	if (closure === undefined || !("selectedItem" in closure))
		return {
			kind: "not-found",
		};
	return {
		kind: "item",
		value: {
			...closure,
			selectedItem: readDiagnosticItemFn(closure.selectedItem),
			containingInputOwner:
				closure.containingInputOwner === null
					? null
					: readDiagnosticItemFn(closure.containingInputOwner),
			inventoryRootItems: closure.inventoryRootItems.map(readDiagnosticItemFn),
			inputItems: closure.inputItems.map(readDiagnosticItemFn),
			jobItems: closure.jobItems.map(readDiagnosticItemFn),
			inboundDeliveries: closure.inboundDeliveries.map(readDiagnosticItemFn),
		},
	};
};
