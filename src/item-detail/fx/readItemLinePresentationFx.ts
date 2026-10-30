import { Effect } from "effect";

import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readEffectiveLineFn } from "~/production-line/fn/readEffectiveLineFn";
import { readItemLineFn } from "~/production-line/fn/readItemLineFn";
import { resolveLineShowFn } from "~/production-line/fn/resolveLineShowFn";
import { lineRulesFx } from "~/production-line/fx/lineRulesFx";

export namespace readItemLinePresentationFx {
	export interface Props {
		readonly ownerItemId: IdSchema.Type;
		readonly lineUid: IdSchema.Type;
		/** Controls bound to the effective Default cannot submit a peer Line. */
		readonly defaultOnly?: boolean;
	}
}

/** New UI intent uses live presentation membership; accepted exact-Line commands do not. */
export const readItemLinePresentationFx = Effect.fn("readItemLinePresentationFx")(function* ({
	ownerItemId,
	lineUid,
	defaultOnly = false,
}: readItemLinePresentationFx.Props) {
	const runtime = yield* readRuntimeFx();
	const owner = runtime.items.find((item) => item.id === ownerItemId);
	if (owner === undefined || owner.location.scope !== "board") return false;
	const line = readItemLineFn({
		item: owner.item,
		lineUid,
	});
	if (line === undefined || line.trigger !== "manual") return false;
	if (
		(defaultOnly || owner.item.ui !== "default") &&
		readEffectiveLineFn({
			ownerItemId,
			ownerItem: owner.item,
			runtime,
		})?.uid !== lineUid
	)
		return false;
	const rules = yield* lineRulesFx({
		origin: owner.location,
		subjectItemId: owner.id,
		rules: line.rules.filter((rule) => rule.type === "show" || rule.type === "hide"),
	}).pipe(
		Effect.provideService(RuntimeFx, {
			read: Effect.succeed(runtime),
		}),
	);
	return resolveLineShowFn({
		line,
		rules,
	});
});
