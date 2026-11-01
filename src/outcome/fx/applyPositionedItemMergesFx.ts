import { Effect, Random } from "effect";
import type { EngineFact } from "~/game-event/type/EngineFact";
import type { BoardRuntimeItemSchema } from "~/game-runtime/schema/BoardRuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { MergeRandomSeedFx } from "~/item-merge/context/MergeRandomSeedFx";
import { MergeRuntimeFx } from "~/item-merge/context/MergeRuntimeFx";
import { readMergeVisitKeyFn } from "~/item-merge/fn/readMergeVisitKeyFn";
import { makeMergeRandomFx } from "~/item-merge/fx/makeMergeRandomFx";
import { resolveMergeRuleFx } from "~/item-merge/fx/resolveMergeRuleFx";
import type { PlacementPlan } from "~/item-placement/type/PlacementPlan";
import { OutcomeCascadeFx } from "~/outcome/context/OutcomeCascadeFx";
import { ItemOutcomeMergeUnavailableError } from "~/outcome/error/ItemOutcomeMergeUnavailableError";
import { withOutcomeCascadeFx } from "./withOutcomeCascadeFx";

const rejectMergeFx = (cause: ItemOutcomeMergeUnavailableError["cause"]) =>
	Effect.fail(
		new ItemOutcomeMergeUnavailableError({
			cause,
		}),
	);

/** Complete ordinary quantity placement precedes one Merge of its first identity against the addressed target. */
export const applyPositionedItemMergesFx = Effect.fn("applyPositionedItemMergesFx")(function* ({
	placement,
	target,
	runtime,
	visitedMerges = new Set<string>(),
}: {
	readonly placement: PlacementPlan;
	readonly target: BoardRuntimeItemSchema.Type;
	readonly runtime: RuntimeSchema.Type;
	readonly visitedMerges?: ReadonlySet<string>;
}) {
	const spawned = placement.spawn[0];
	const source = runtime.items.find(
		(item): item is BoardRuntimeItemSchema.Type =>
			item.id === spawned?.id && item.location.scope === "board",
	);
	if (
		source === undefined ||
		source.id === target.id ||
		source.location.space !== target.location.space
	)
		return {
			runtime,
			facts: [],
		};
	const admitFx = yield* OutcomeCascadeFx;
	const resolved = yield* resolveMergeRuleFx({
		source,
		target,
	}).pipe(Effect.catchTag("MergeRuleNotFoundError", () => Effect.succeed(undefined)));
	if (resolved === undefined)
		return {
			runtime,
			facts: [],
		};
	const visit = readMergeVisitKeyFn({
		source,
		target,
		rule: resolved.rule,
		ruleIndex: resolved.index,
	});
	if (visitedMerges.has(visit))
		return {
			runtime,
			facts: [],
		};
	if (admitFx === undefined || !(yield* admitFx))
		return {
			runtime,
			facts: [],
		};
	const merged = yield* makeMergeRandomFx({
		program: (yield* MergeRuntimeFx).applyFx({
			runtime,
			source,
			target,
			rule: resolved.rule,
			ruleIndex: resolved.index,
			visitedMerges: new Set([
				...visitedMerges,
				visit,
			]),
		}),
		source,
		target,
		rule: resolved.rule,
		ruleIndex: resolved.index,
	}).pipe(
		Effect.provideService(MergeRandomSeedFx, Random.next),
		Effect.catchTags({
			ItemStatefulError: rejectMergeFx,
			MergeUnavailableError: rejectMergeFx,
			InputRunPlanInvalidError: rejectMergeFx,
			DropDestinationUnavailableError: rejectMergeFx,
			JobOwnerBusyError: rejectMergeFx,
			SpaceNotFoundError: rejectMergeFx,
		}),
	);
	return {
		runtime: merged.runtime,
		facts: [
			{
				type: "item:merged",
				space: source.location.space,
				sourceItemId: source.id,
				sourceItemUid: source.item.uid,
				targetItemId: target.id,
				targetItemUid: target.item.uid,
				targetLocation: target.location,
				mergeUid: resolved.rule.uid,
				on: resolved.rule.on,
				via: "placement",
			} satisfies EngineFact,
			...merged.facts,
		],
	};
}, withOutcomeCascadeFx);
