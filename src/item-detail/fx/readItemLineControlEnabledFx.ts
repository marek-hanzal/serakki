import { Effect } from "effect";

import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readItemLineFn } from "~/production-line/fn/readItemLineFn";
import { resolveLineEnableFn } from "~/production-line/fn/resolveLineEnableFn";
import { lineRulesFx } from "~/production-line/fx/lineRulesFx";

export namespace readItemLineControlEnabledFx {
	export interface Props {
		readonly ownerItemId: IdSchema.Type;
		readonly lineUid: IdSchema.Type;
	}
}

/** Rechecks live Line enablement after the Detail content has admitted a command. */
export const readItemLineControlEnabledFx = Effect.fn("readItemLineControlEnabledFx")(function* ({
	ownerItemId,
	lineUid,
}: readItemLineControlEnabledFx.Props) {
	const runtime = yield* readRuntimeFx();
	const owner = runtime.items.find((item) => item.id === ownerItemId);
	if (owner === undefined || owner.location.scope !== "board") return false;
	const line = readItemLineFn({
		item: owner.item,
		lineUid,
	});
	if (line === undefined) return false;
	const rules = yield* lineRulesFx({
		origin: owner.location,
		subjectItemId: owner.id,
		rules: line.rules.filter((rule) => rule.type === "enable" || rule.type === "disable"),
	}).pipe(
		Effect.provideService(RuntimeFx, {
			read: Effect.succeed(runtime),
		}),
	);
	return resolveLineEnableFn({
		line,
		rules,
	});
});
