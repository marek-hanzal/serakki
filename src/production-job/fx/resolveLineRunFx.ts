import { Effect } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { createLineAdmissionSnapshotFx } from "~/production-job/fx/createLineAdmissionSnapshotFx";
import type { LineRun } from "~/production-job/type/LineRun";
import { readBoardItemLineFx } from "~/production-job/fx/readBoardItemLineFx";
import { readItemLineFn } from "~/production-line/fn/readItemLineFn";
import { LineNotFoundError } from "~/production-line/error/LineNotFoundError";
import { evaluateLineFx } from "~/production-line/fx/evaluateLineFx";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";
import { resolveInfluencedDurationFx } from "~/influence/fx/resolveInfluencedDurationFx";

export namespace resolveLineRunFx {
	export interface Props {
		readonly executionUid: IdSchema.Type;
		readonly ownerItemId: IdSchema.Type;
		readonly runtime: RuntimeSchema.Type;
		readonly snapshot?: createLineAdmissionSnapshotFx.Result;
	}
}

/** Production composes shared Line requirements with its own visibility and captured work time. */
export const resolveLineRunFx = Effect.fn("resolveLineRunFx")(function* ({
	executionUid,
	ownerItemId,
	runtime,
	snapshot,
}: resolveLineRunFx.Props) {
	const { owner, line } = yield* snapshot === undefined
		? readBoardItemLineFx({
				ownerItemId,
				executionUid,
				runtime,
			})
		: snapshot.readLineFx({
				ownerItemId,
				executionUid,
				runtime,
			});
	const definition = readItemLineFn({
		item: owner.item,
		lineUid: line.lineUid,
	});
	if (definition === undefined)
		return yield* Effect.fail(
			new LineNotFoundError({
				itemId: owner.id,
				lineUid: line.lineUid,
			}),
		);
	const compiled = yield* evaluateLineFx({
		definitions: owner.item,
		line: definition,
		ownerItemId,
		executionUid,
		origin: owner.location,
		runtime,
	});
	const show = (yield* evaluateConditionGateFx({
		definitions: owner.item,
		allow: line.show,
		veto: line.hide,
		runtime,
		origin: owner.location,
		subjectItemId: owner.id,
	})).active;
	const runtimeMs = yield* resolveInfluencedDurationFx({
		definitions: owner.item,
		durationMs: line.runtimeMs,
		influenceUids: line.influences ?? [],
		runtime,
		origin: owner.location,
		subjectItemId: owner.id,
	});
	const plan =
		compiled.plan === undefined || runtimeMs === undefined
			? undefined
			: {
					ownerItemId,
					executionUid,
					lineUid: line.lineUid,
					runtimeMs,
					input: compiled.plan.input,
				};
	return {
		ownerItemId,
		executionUid,
		show,
		enable: compiled.availability.active,
		availability: compiled.availability,
		runtimeMs,
		input: compiled.input,
		ready: plan !== undefined,
		plan,
	} satisfies LineRun.Resolution;
});
