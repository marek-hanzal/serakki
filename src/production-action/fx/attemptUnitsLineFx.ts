import { MergeRandomSeedFx } from "~/item-merge/context/MergeRandomSeedFx";
import { Effect, Random } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeFactResult } from "~/game-runtime/type/RuntimeFactResult";
import type { EngineFact } from "~/game-event/type/EngineFact";
import type { GameConfigFx } from "~/game-config/context/GameConfigFx";
import type { ItemStackFx } from "~/item-stack/context/ItemStackFx";
import type { MergeRuntimeFx } from "~/item-merge/context/MergeRuntimeFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { readItemPhysicalContextFx } from "~/item-location/fx/readItemPhysicalContextFx";
import { readItemRemainingUnitsFn } from "~/production-action/fn/readItemRemainingUnitsFn";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { selectItemLineFx } from "~/item-definition/fx/selectItemLineFx";
import { evaluateLineFx } from "~/production-line/fx/evaluateLineFx";
import { settleActionOutcomeFx } from "~/production-action/fx/settleActionOutcomeFx";

export namespace attemptUnitsLineFx {
	export interface Props {
		readonly itemId: IdSchema.Type;
		readonly runtime: RuntimeSchema.Type;
		readonly randomSeed: string;
	}
}

/** Responds to one actual zero transition; absence or a blocked Line never schedules another attempt. */
export const attemptUnitsLineFx = Effect.fn("attemptUnitsLineFx")(function* ({
	itemId,
	runtime,
	randomSeed,
}: attemptUnitsLineFx.Props): Effect.fn.Return<
	RuntimeFactResult,
	ItemStackFx.Error,
	GameConfigFx | RuntimeFx | ItemStackFx | MergeRuntimeFx
> {
	const item = runtime.items.find((candidate) => candidate.id === itemId);
	if (item === undefined || readItemRemainingUnitsFn(item) !== 0)
		return {
			runtime,
			facts: [],
		};
	const { origin } = yield* readItemPhysicalContextFx({
		item,
		runtime,
	});
	const inheritedSeedFx = yield* MergeRandomSeedFx;
	// Capture the enclosing stream before the local seed can observe fresh identities.
	const seed =
		inheritedSeedFx === undefined
			? randomSeed
			: `serakki:placement-units-line:v1:${yield* inheritedSeedFx}`;
	return yield* Effect.gen(function* () {
		const line = yield* selectItemLineFx({
			item,
			type: "units",
			origin,
			runtime,
			randomSeed: `${seed}:choice`,
		});
		if (line === undefined)
			return {
				runtime,
				facts: [],
			};
		const evaluated = yield* evaluateLineFx({
			line,
			ownerItemId: item.id,
			executionUid: readItemLineUseUidFn({
				type: "units",
				uid: line.uid,
			}),
			origin,
			runtime,
		});
		if (evaluated.plan === undefined)
			return {
				runtime,
				facts: [],
			};
		const applied = yield* settleActionOutcomeFx({
			input: evaluated.plan.input,
			ownerItemId: item.id,
			lineUid: line.uid,
			origin,
			outcome: line.outcome,
			runtime,
		});
		if (applied.type === "block")
			return {
				runtime,
				facts: [],
			};
		let draft = applied.runtime;
		const facts: EngineFact[] = [
			...applied.facts,
		];
		for (const payerId of applied.depletedItemIds) {
			const reaction = yield* attemptUnitsLineFx({
				itemId: payerId,
				runtime: draft,
				randomSeed: `${seed}:payer:${payerId}`,
			});
			draft = reaction.runtime;
			facts.push(...reaction.facts);
		}
		return {
			runtime: draft,
			facts,
		};
	}).pipe(
		Effect.provideService(RuntimeFx, {
			read: Effect.succeed(runtime),
		}),
		Random.withSeed(seed),
	);
});
