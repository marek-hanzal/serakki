import { Effect } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import { ActionLineUnavailableError } from "~/production-job/error/ActionLineUnavailableError";
import { readActionLineFn } from "~/production/fn/readActionLineFn";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";
import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardItemReference } from "~/item-interaction/type/BoardItemReference";
import { readBoardItemReferenceFx } from "~/item-interaction/fx/readBoardItemReferenceFx";
import { BoardItemReferenceConflictError } from "~/item-interaction/error/BoardItemReferenceConflictError";

export namespace readActionLineStartTargetFx {
	export interface Props {
		readonly ownerItemId: IdSchema.Type;
		readonly runtime: RuntimeSchema.Type;
		readonly ownerIdentity?: Omit<BoardItemReference, "itemId">;
	}
}

/** Resolves the exact live owner’s sole visible recipe for an Action. */
export const readActionLineStartTargetFx = Effect.fnUntraced(function* ({
	ownerItemId,
	runtime,
	ownerIdentity,
}: readActionLineStartTargetFx.Props) {
	const owner =
		ownerIdentity === undefined
			? yield* readRuntimeItemByIdFx({
					itemId: ownerItemId,
					runtime,
				})
			: yield* readBoardItemReferenceFx({
					reference: {
						itemId: ownerItemId,
						...ownerIdentity,
					},
					runtime,
				});
	if (ownerIdentity !== undefined && ownerIdentity.location.space !== runtime.currentSpace)
		return yield* Effect.fail(
			new BoardItemReferenceConflictError({
				itemId: ownerItemId,
			}),
		);
	const line = readActionLineFn({
		item: owner.item,
	});
	if (line === undefined) {
		return yield* Effect.fail(
			new ActionLineUnavailableError({
				ownerItemId,
			}),
		);
	}
	const gate = yield* evaluateConditionGateFx({
		explain: false,
		definitions: owner.item,
		conditionUid: line.visible,

		origin: owner.location,
		subjectItemId: owner.id,
		runtime,
	});
	if (!gate.active) {
		return yield* Effect.fail(
			new ActionLineUnavailableError({
				ownerItemId,
			}),
		);
	}
	return line;
});
