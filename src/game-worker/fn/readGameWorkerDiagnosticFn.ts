import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { readRuntimeSnapshotFn } from "~/studio-board/fn/readRuntimeSnapshotFn";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";

/** The query adds only its explicit discriminator to the Studio-owned portable diagnostic projection. */
export const readGameWorkerDiagnosticFn = (
	runtime: RuntimeSchema.Type,
	focus: Extract<
		GameWorkerProtocolSchema.Operation,
		{
			op: "studio.inspectState";
		}
	>["payload"]["focus"],
): GameWorkerProtocolSchema.Diagnostic => {
	const value = readRuntimeSnapshotFn(runtime, focus.kind === "item" ? focus.itemId : undefined);
	if (value === undefined)
		return {
			kind: "not-found",
		};
	return "selectedItem" in value
		? {
				kind: "item",
				value,
			}
		: {
				kind: "world",
				value,
			};
};
