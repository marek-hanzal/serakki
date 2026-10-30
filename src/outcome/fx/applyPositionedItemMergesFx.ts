import { Effect, Random } from "effect";
import type { EngineFact } from "~/game-event/type/EngineFact";
import type { BoardRuntimeItemSchema } from "~/game-runtime/schema/BoardRuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { isSameGridLocationFn } from "~/item-location/fn/isSameGridLocationFn";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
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

/** Ordinary placement has already admitted the entire quantity. Only the authored
 * address is inspected; each next identity observes earlier merge settlement. */
export const applyPositionedItemMergesFx = Effect.fn("applyPositionedItemMergesFx")(function* ({
	placement,
	origin,
	runtime,
	visitedMerges = new Set<string>(),
}: {
	readonly placement: PlacementPlan;
	readonly origin: BoardLocationSchema.Type;
	readonly runtime: RuntimeSchema.Type;
	readonly visitedMerges?: ReadonlySet<string>;
}) {
	let draft = runtime;
	const facts: EngineFact[] = [];
	const admitFx = yield* OutcomeCascadeFx;
	for (const spawned of placement.spawn) {
		const source = draft.items.find(
			(item): item is BoardRuntimeItemSchema.Type =>
				item.id === spawned.id && item.location.scope === "board",
		);
		const target = draft.items.find(
			(item): item is BoardRuntimeItemSchema.Type =>
				item.location.scope === "board" &&
				isSameGridLocationFn({
					left: item.location,
					right: origin,
				}),
		);
		if (source === undefined || target === undefined) continue;
		if (source.id === target.id || source.location.space !== target.location.space) continue;
		const resolved = yield* resolveMergeRuleFx({
			source,
			target,
		}).pipe(Effect.catchTag("MergeRuleNotFoundError", () => Effect.succeed(undefined)));
		if (resolved === undefined) continue;
		const visit = readMergeVisitKeyFn({
			source,
			target,
			rule: resolved.rule,
			ruleIndex: resolved.index,
		});
		if (visitedMerges.has(visit)) continue;
		if (admitFx === undefined || !(yield* admitFx)) break;
		const merged = yield* makeMergeRandomFx({
			program: (yield* MergeRuntimeFx).applyFx({
				runtime: draft,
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
				JobOwnerBusyError: rejectMergeFx,
				ItemUnitsUnavailableError: rejectMergeFx,
				PreviousSpaceUnavailableError: rejectMergeFx,
				MergeTransportUnavailableError: rejectMergeFx,
				SpaceNotFoundError: rejectMergeFx,
			}),
		);
		draft = merged.runtime;
		facts.push(
			{
				type: "item:merged",
				space: source.location.space,
				sourceItemId: source.id,
				sourceItemUid: source.item.uid,
				targetItemId: target.id,
				targetItemUid: target.item.uid,
				targetLocation: target.location,
				action: resolved.rule.action,
				effect: resolved.rule.effect,
				resultItemUid:
					resolved.rule.effect === "replace" || resolved.rule.effect === "stack"
						? resolved.rule.result
						: undefined,
				via: "placement",
			},
			...merged.facts,
		);
	}
	return {
		runtime: draft,
		facts,
	};
}, withOutcomeCascadeFx);
