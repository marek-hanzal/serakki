import { readBoardItemLineFx } from "~/production-line/fx/readBoardItemLineFx";
import type { createLineAdmissionSnapshotFx } from "~/production-line/fx/createLineAdmissionSnapshotFx";
import { Effect } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { TimeSchema } from "~/game-value/schema/TimeSchema";
import { resolveInputRunFx } from "~/production-input/fx/resolveInputRunFx";
import type { InputRun } from "~/production-input/type/InputRun";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";
import type { LineRun } from "~/production-line/type/LineRun";
import { LineRunUnavailableError } from "~/production-line/error/LineRunUnavailableError";
import { LineTriggerEnumSchema } from "~/production-line/schema/LineTriggerEnumSchema";
import { isLineAdmissionOpenFn } from "~/production-line/fn/isLineAdmissionOpenFn";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { resolveInfluencedDurationFx } from "~/influence/fx/resolveInfluencedDurationFx";

export namespace resolveLineRunFx {
	export interface Props {
		lineUid: IdSchema.Type;
		ownerItemId: IdSchema.Type;
		runtime: RuntimeSchema.Type;
		readonly snapshot?: createLineAdmissionSnapshotFx.Result;
	}
}

const planLineRunFn = ({
	enable,
	input,
	lineUid,
	ownerItemId,
	runtimeMs,
}: {
	readonly enable: boolean;
	readonly input: readonly InputRun.Resolution[];
	readonly lineUid: IdSchema.Type;
	readonly ownerItemId: IdSchema.Type;
	readonly runtimeMs: TimeSchema.Type | undefined;
}) => {
	if (runtimeMs === undefined || !enable || input.some(({ resolution }) => !resolution.ready))
		return undefined;

	const inputPlans: InputRun.Plan[] = [];
	for (const { plan } of input) {
		if (plan === undefined) return undefined;
		inputPlans.push(plan);
	}
	return {
		ownerItemId,
		lineUid,
		runtimeMs,
		input: inputPlans,
	} satisfies LineRun.Plan;
};

/**
 * Resolves one line run against one explicit immutable runtime snapshot.
 *
 * Nested rule queries are provided the same snapshot, so the serialized runtime
 * mutation planner can make queue, rule, and input decisions without a stale-plan race.
 */
export const resolveLineRunFx = Effect.fn("resolveLineRunFx")(function* ({
	lineUid,
	ownerItemId,
	runtime,
	snapshot,
}: resolveLineRunFx.Props) {
	const { owner, line } = yield* snapshot === undefined
		? readBoardItemLineFx({
				ownerItemId,
				lineUid,
				runtime,
			})
		: snapshot.readLineFx({
				ownerItemId,
				lineUid,
				runtime,
			});
	if (
		line.trigger === LineTriggerEnumSchema.enum["item-termination"] &&
		!isLineAdmissionOpenFn({
			owner,
			lineUid,
		})
	)
		return yield* Effect.fail(
			new LineRunUnavailableError({
				ownerItemId,
				lineUid,
			}),
		);
	const availability = yield* evaluateConditionGateFx({
		allow: line.enable,
		veto: line.disable,
		runtime,
		origin: owner.location,
		subjectItemId: owner.id,
	});
	const visibility = yield* evaluateConditionGateFx({
		allow: line.show,
		veto: line.hide,
		runtime,
		origin: owner.location,
		subjectItemId: owner.id,
	});
	const show = visibility.active;
	const enable = availability.active;
	const runtimeMs = yield* resolveInfluencedDurationFx({
		durationMs: line.runtimeMs,
		influenceUids: line.influences ?? [],
		runtime,
		origin: owner.location,
		subjectItemId: owner.id,
	});
	const resolvedInputs: InputRun.Resolution[] = [];
	const reservedUnits = new Map<IdSchema.Type, number>();
	for (const [inputIndex, configuredInput] of line.input.entries()) {
		const resolvedInput = yield* resolveInputRunFx({
			input: configuredInput,
			inputIndex,
			lineUid,
			ownerItemId,
			reservedUnits,
			runtime,
		});
		resolvedInputs.push(resolvedInput);

		const unitPlan = resolvedInput.plan?.units;
		if (unitPlan !== undefined) {
			reservedUnits.set(
				unitPlan.itemId,
				(reservedUnits.get(unitPlan.itemId) ?? 0) + unitPlan.cost,
			);
		}
	}
	const input = resolvedInputs;
	const plan = planLineRunFn({
		enable,
		input,
		lineUid,
		ownerItemId,
		runtimeMs,
	});
	const ready = plan !== undefined;

	return {
		ownerItemId,
		lineUid,
		show,
		enable,
		availability,
		runtimeMs,
		input,
		ready,
		plan,
	} satisfies LineRun.Resolution;
});
