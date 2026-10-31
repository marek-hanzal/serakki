import type { createLineAdmissionSnapshotFx } from "~/line-execution/fx/createLineAdmissionSnapshotFx";
import { Effect } from "effect";

import { resolveActionUnitFx } from "~/production-action/fx/resolveActionUnitFx";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { TypeSchema } from "~/production-input/schema/TypeSchema";
import type { resolveLineStartFx } from "~/line-execution/fx/resolveLineStartFx";
import { readBoardItemLineFx } from "~/line-execution/fx/readBoardItemLineFx";
import { LineRunUnavailableError } from "~/line-execution/error/LineRunUnavailableError";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

export namespace assertLineEnqueueConditionsFx {
	export interface Props {
		readonly resolution: resolveLineStartFx.Result;
		readonly runtime: RuntimeSchema.Type;
		readonly snapshot?: createLineAdmissionSnapshotFx.Result;
	}
}

/**
 * Validates hard queue conditions while allowing only missing concrete material to wait.
 *
 * Queue admission, queued Autofill and queue projection share these checks so units, rules,
 * non-material inputs cannot diverge while material is missing.
 */
export const assertLineEnqueueConditionsFx = Effect.fn("assertLineEnqueueConditionsFx")(function* ({
	resolution,
	runtime,
	snapshot,
}: assertLineEnqueueConditionsFx.Props) {
	if (resolution.run.runtimeMs === undefined)
		return yield* new LineRunUnavailableError({
			ownerItemId: resolution.ownerItemId,
			executionUid: resolution.executionUid,
			reason: "invalid-runtime",
		});
	const props = {
		ownerItemId: resolution.ownerItemId,
		executionUid: resolution.executionUid,
		runtime,
	};
	const { line } = yield* snapshot === undefined
		? readBoardItemLineFx(props)
		: snapshot.readLineFx(props);

	const reservedUnits = new Map<IdSchema.Type, number>();
	let missingConcreteInputsOnly = resolution.run.enable;
	let blockedInput:
		| {
				reason: "input-unavailable" | "units-unavailable";
				inputIndex: number;
		  }
		| undefined;
	for (const [inputIndex, runInput] of resolution.run.input.entries()) {
		const configuredInput = line.input[inputIndex];
		if (configuredInput === undefined) {
			missingConcreteInputsOnly = false;
			blockedInput = {
				reason: "input-unavailable",
				inputIndex,
			};
			break;
		}
		// biome-ignore-start lint/plugin/review-long-condition: Waiting is valid only for an unready material input with a concrete missing quantity in both resolved and authored forms.
		if (
			!runInput.resolution.ready &&
			(runInput.resolution.type !== TypeSchema.enum.Materials ||
				configuredInput.type !== TypeSchema.enum.Materials ||
				runInput.resolution.missingQuantity === 0)
		) {
			missingConcreteInputsOnly = false;
			blockedInput = {
				reason: "input-unavailable",
				inputIndex,
			};
			break;
		}
		// biome-ignore-end lint/plugin/review-long-condition: Queueable missing-material check ends here.
		// Run plans omit missing materials. Recheck every cost against one budget,
		// including ready plans that did not account for those earlier missing inputs.
		const units = yield* resolveActionUnitFx({
			units: configuredInput.units,
			ownerItemId: resolution.ownerItemId,
			reservedUnits,
			targetItemId: runInput.plan?.units?.itemId,
			runtime,
		});
		if (!units.ready) {
			missingConcreteInputsOnly = false;
			blockedInput = {
				reason: "units-unavailable",
				inputIndex,
			};
			break;
		}
		if (units.plan !== undefined) {
			reservedUnits.set(
				units.plan.itemId,
				(reservedUnits.get(units.plan.itemId) ?? 0) + units.plan.cost,
			);
		}
	}
	if (!missingConcreteInputsOnly) {
		return yield* Effect.fail(
			new LineRunUnavailableError({
				ownerItemId: resolution.ownerItemId,
				executionUid: resolution.executionUid,
				...(resolution.run.enable
					? blockedInput
					: {
							reason: "disabled" as const,
						}),
			}),
		);
	}
});
