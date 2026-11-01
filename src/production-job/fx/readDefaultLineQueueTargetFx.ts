import { Effect, Option } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import { DefaultLineQueueUnavailableError } from "~/production-job/error/DefaultLineQueueUnavailableError";
import { narrowLineOwnerItemFn } from "~/production-job/fn/narrowLineOwnerItemFn";
import { readEffectiveLineFn } from "~/production-job/fn/readEffectiveLineFn";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";
import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RevisionSchema } from "~/item-revision/schema/RevisionSchema";
import { assertRevisionFx } from "~/item-revision/fx/assertRevisionFx";

export namespace readDefaultLineQueueTargetFx {
	export interface Props {
		readonly ownerItemId: IdSchema.Type;
		readonly runtime: RuntimeSchema.Type;
		readonly ownerRevision?: RevisionSchema.Type;
	}
}

/** Resolves the current visible Default for a player queue action without changing its selection. */
export const readDefaultLineQueueTargetFx = Effect.fn("readDefaultLineQueueTargetFx")(function* ({
	ownerItemId,
	runtime,
	ownerRevision,
}: readDefaultLineQueueTargetFx.Props) {
	const owner = yield* readRuntimeItemByIdFx({
		itemId: ownerItemId,
		runtime,
	});
	if (ownerRevision !== undefined)
		yield* assertRevisionFx({
			entityId: owner.id,
			actualRevision: owner.revision,
			expectedRevision: ownerRevision,
		});
	const ownerItem = Option.getOrUndefined(narrowLineOwnerItemFn(owner.item));
	if (ownerItem === undefined) {
		return yield* Effect.fail(
			new DefaultLineQueueUnavailableError({
				ownerItemId,
			}),
		);
	}
	const line = readEffectiveLineFn({
		ownerItemId,
		ownerItem,
		runtime,
	});
	if (line === undefined) {
		return yield* Effect.fail(
			new DefaultLineQueueUnavailableError({
				ownerItemId,
			}),
		);
	}
	// Off-Board owners retain the ordinary command admission and its rejection precedence.
	if (owner.location.scope !== "board") return line;
	const gate = yield* evaluateConditionGateFx({
		definitions: owner.item,
		allow: line.show,
		veto: line.hide,
		origin: owner.location,
		subjectItemId: owner.id,
		runtime,
	});
	if (!gate.active) {
		return yield* Effect.fail(
			new DefaultLineQueueUnavailableError({
				ownerItemId,
			}),
		);
	}
	return line;
});
