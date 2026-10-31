import type { IdSchema } from "~/game-value/schema/IdSchema";
import { hasOwnerStackOutcomeFn } from "~/outcome/fn/hasOwnerStackOutcomeFn";
import { MergeRandomSeedFx } from "~/item-merge/context/MergeRandomSeedFx";
import { abortJobRuntimeFx } from "~/line-execution/fx/abortJobRuntimeFx";
import { forceRemoveRuntimeItemFx } from "~/game-runtime/fx/forceRemoveRuntimeItemFx";
import { Effect, Random } from "effect";
import type { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";

import { removeRuntimeItemIdentityFx } from "~/game-runtime/fx/removeRuntimeItemIdentityFx";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import type { EngineFact } from "~/game-event/type/EngineFact";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { LocationScopeEnumSchema } from "~/item-location/schema/LocationScopeEnumSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";

/** Common atomic terminal removal: detach, resolve against the input snapshot, then place outcome. */
export const settleTerminalItemRuntimeFx = Effect.fn("settleTerminalItemRuntimeFx")(function* ({
	item,
	cause,
	removalMode,
	origin,
	outcome,
	lineUid,
	randomSeed,
	runtime,
}: {
	readonly item: RuntimeItemSchema.Type;
	readonly cause: "expired" | "depleted";
	readonly removalMode?: "kill-switch";
	readonly origin: BoardLocationSchema.Type;
	readonly outcome?: OutcomeTableSchema.Type;
	readonly lineUid?: IdSchema.Type;
	readonly randomSeed: string;
	readonly runtime: RuntimeSchema.Type;
}) {
	const inheritedSeedFx = yield* MergeRandomSeedFx;
	const seed =
		inheritedSeedFx === undefined
			? randomSeed
			: `serakki:placement-terminal-outcome:v1:${yield* inheritedSeedFx}`;
	const settled = yield* Effect.gen(function* () {
		const resolved =
			outcome === undefined
				? ({
						roll: [],
					} satisfies resolveOutcomeTableFx.Result)
				: yield* resolveOutcomeTableFx({
						ownerItemId: item.id,
						origin,
						outcome,
						lineUid,
					});
		const retainForTransform = hasOwnerStackOutcomeFn({
			ownerItemId: item.id,
			roll: resolved.roll,
		});
		let draft = runtime;
		const removalFacts: EngineFact[] = [];
		if (retainForTransform) {
			draft = {
				...runtime,
				items: runtime.items.map((candidate) =>
					candidate.id === item.id && candidate.location.scope !== "board"
						? {
								...candidate,
								location: {
									scope: "terminal",
									origin,
								},
							}
						: candidate,
				),
			};
		} else if (removalMode === "kill-switch") {
			const removal = yield* forceRemoveRuntimeItemFx({
				item,
				origin,
				runtime,
			});
			draft = removal.runtime;
			removalFacts.push(...removal.facts);
		} else {
			const removal = yield* removeRuntimeItemIdentityFx({
				item,
				runtime,
			});
			draft = removal.runtime;
			removalFacts.push(...removal.events);
		}
		let abortedFacts: readonly EngineFact[] = [];
		const materialJobId =
			item.location.scope === "job" || item.location.scope === "reserved"
				? item.location.jobId
				: undefined;
		if (
			(retainForTransform || removalMode !== "kill-switch") &&
			materialJobId !== undefined &&
			draft.jobs.some((job) => job.id === materialJobId)
		) {
			const aborted = yield* abortJobRuntimeFx({
				reason: cause === "expired" ? "material-expired" : "material-depleted",
				jobId: materialJobId,
				overflow: removalMode === "kill-switch" ? "discard" : undefined,
				runtime: draft,
			});
			draft = aborted.runtime;
			abortedFacts = aborted.facts;
		}
		const placement = yield* applyOutcomeTableFx({
			ownershipRuntime: runtime,
			overflow: removalMode === "kill-switch" ? "discard" : undefined,
			outcome: resolved,
			runtime: draft,
		});
		if (placement.type === "block") return yield* Effect.fail(placement.error);
		return {
			runtime: placement.runtime,
			removalFacts,
			abortedFacts,
			outcomeEffects: placement.effects,
			outcomeDiscarded: placement.discarded.map(
				(loss): GameEventSchema.Type => ({
					type: GameEventEnumSchema.enum.ItemDiscarded,
					space: origin.space,
					ownerItemId: item.id,
					itemUid: loss.itemUid,
					quantity: loss.quantity,
					source: cause === "expired" ? "expiry-outcome" : "depletion-outcome",
					reason: loss.reason,
				}),
			),
		};
	}).pipe(
		Effect.provideService(RuntimeFx, {
			read: Effect.succeed(runtime),
		}),
		Random.withSeed(seed),
	);
	const { removalFacts, abortedFacts, outcomeEffects, outcomeDiscarded } = settled;
	const itemWasVisible = item.location.scope === LocationScopeEnumSchema.enum.Board;
	const replacementItemIds = outcomeEffects.flatMap((effect) => {
		if (effect.type === "item") return effect.placement.spawn.map((spawned) => spawned.id);
		if (
			(effect.type === "stack" || effect.type === "restore") &&
			effect.activatedItemId !== undefined
		)
			return [
				effect.activatedItemId,
			];
		return [];
	});
	return {
		runtime: settled.runtime,
		facts: [
			...removalFacts,
			{
				type: "lifecycle:settled",
				cause,
				itemId: item.id,
				itemUid: item.item.uid,
				location: origin,
				visible: itemWasVisible,
				replacementItemIds,
			} satisfies EngineFact,
			...abortedFacts,
			...(outcomeEffects.length > 0
				? [
						{
							type: "outcome:applied",
							originItemId: item.id,
							effects: outcomeEffects,
						} satisfies EngineFact,
					]
				: []),
			...outcomeDiscarded,
		],
	};
});
