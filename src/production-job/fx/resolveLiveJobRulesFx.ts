import { Effect } from "effect";
import { lineRulesFx } from "~/production-line/fx/lineRulesFx";
import { readLineRuleBlockersFn } from "~/production-line/fn/readLineRuleBlockersFn";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";

export const resolveLiveJobRulesFx = Effect.fnUntraced(function* ({
	line,
	origin,
	runtime,
	subjectItemId,
}: {
	readonly line: LineSchema.Type;
	readonly origin: BoardLocationSchema.Type;
	readonly runtime: RuntimeSchema.Type;
	readonly subjectItemId: IdSchema.Type;
}) {
	const availabilityRules = line.rules.flatMap((rule, ruleIndex) =>
		rule.type === "enable" || rule.type === "disable"
			? [
					{
						rule,
						ruleIndex,
					},
				]
			: [],
	);
	const rules = yield* lineRulesFx({
		origin,
		subjectItemId,
		rules: availabilityRules.map(({ rule }) => rule),
	}).pipe(
		Effect.provideService(RuntimeFx, {
			read: Effect.succeed(runtime),
		}),
	);
	return readLineRuleBlockersFn({
		line: {
			enable: line.enable,
			rules: availabilityRules.map(({ rule }) => rule),
		},
		rules,
	}).map((blocker) =>
		blocker.type === "disabled"
			? blocker
			: {
					...blocker,
					ruleIndex: availabilityRules[blocker.ruleIndex]!.ruleIndex,
				},
	);
});
