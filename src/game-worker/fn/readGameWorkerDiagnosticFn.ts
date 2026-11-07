import { match, P } from "ts-pattern";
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
	const value = readRuntimeSnapshotFn(
		runtime,
		match(focus)
			.with(
				{
					kind: "item",
					itemId: P.select(),
				},
				(itemId) => itemId,
			)
			.otherwise(() => undefined),
	);
	if (value === undefined)
		return {
			kind: "not-found",
		};
	return match(value)
		.returnType<GameWorkerProtocolSchema.Diagnostic>()
		.with(
			{
				selectedItem: P.unknown,
			},
			(value) => ({
				kind: "item",
				value,
			}),
		)
		.otherwise((value) => ({
			kind: "world",
			value,
		}));
};
