import { Effect, Option } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import { DefaultLineQueueUnavailableError } from "~/production-job/error/DefaultLineQueueUnavailableError";
import { narrowLineOwnerItemFn } from "~/production-line/fn/narrowLineOwnerItemFn";
import { readEffectiveLineFn } from "~/production-line/fn/readEffectiveLineFn";
import { resolveLineShowFn } from "~/production-line/fn/resolveLineShowFn";
import { lineRulesFx } from "~/production-line/fx/lineRulesFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

export namespace readDefaultLineQueueTargetFx {
	export interface Props {
		readonly ownerItemId: IdSchema.Type;
		readonly runtime: RuntimeSchema.Type;
	}
}

/** Resolves the current visible Default for a player queue action without changing its selection. */
export const readDefaultLineQueueTargetFx = Effect.fn("readDefaultLineQueueTargetFx")(function* ({
	ownerItemId,
	runtime,
}: readDefaultLineQueueTargetFx.Props) {
	const owner = yield* readRuntimeItemByIdFx({
		itemId: ownerItemId,
		runtime,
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
	const rules = yield* lineRulesFx({
		origin: owner.location,
		subjectItemId: owner.id,
		rules: line.rules.filter((rule) => rule.type === "show" || rule.type === "hide"),
	}).pipe(
		Effect.provideService(RuntimeFx, {
			read: Effect.succeed(runtime),
		}),
	);
	if (
		!resolveLineShowFn({
			line,
			rules,
		})
	) {
		return yield* Effect.fail(
			new DefaultLineQueueUnavailableError({
				ownerItemId,
			}),
		);
	}
	return line;
});
