import { MergeRandomSeedFx } from "~/item-merge/context/MergeRandomSeedFx";
import { abortJobRuntimeFx } from "~/production-job/fx/abortJobRuntimeFx";
import { forceRemoveRuntimeItemFx } from "~/game-runtime/fx/forceRemoveRuntimeItemFx";
import { Effect, Random } from "effect";
import type { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import type { AppliedOutcome } from "~/game-event/type/EngineFact";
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
	randomSeed,
	runtime,
}: {
	readonly item: RuntimeItemSchema.Type;
	readonly cause: "expired" | "depleted";
	readonly removalMode?: "kill-switch";
	readonly origin: BoardLocationSchema.Type;
	readonly outcome?: OutcomeTableSchema.Type;
	readonly randomSeed: string;
	readonly runtime: RuntimeSchema.Type;
}) {
	const removal =
		removalMode === "kill-switch"
			? yield* forceRemoveRuntimeItemFx({
					item,
					origin,
					runtime,
				})
			: yield* removeRuntimeItemIdentityFx({
					item,
					runtime,
				});
	const removalFacts = "facts" in removal ? removal.facts : removal.events;
	let draft = removal.runtime;
	let abortedFacts: readonly EngineFact[] = [];
	const materialJobId =
		item.location.scope === "job" || item.location.scope === "reserved"
			? item.location.jobId
			: undefined;
	if (
		removalMode !== "kill-switch" &&
		materialJobId !== undefined &&
		draft.jobs.some((job) => job.id === materialJobId)
	) {
		const aborted = yield* abortJobRuntimeFx({
			reason: cause === "expired" ? "material-expired" : "material-depleted",
			jobId: materialJobId,
			runtime: draft,
		}).pipe(
			Effect.provideService(RuntimeFx, {
				read: Effect.succeed(runtime),
			}),
		);
		draft = aborted.runtime;
		abortedFacts = aborted.facts;
	}
	let outcomeEffects: readonly AppliedOutcome[] = [];
	let outcomeDiscarded: readonly GameEventSchema.Type[] = [];
	if (outcome !== undefined) {
		const inheritedSeedFx = yield* MergeRandomSeedFx;
		const seed =
			inheritedSeedFx === undefined
				? randomSeed
				: `serakki:placement-terminal-outcome:v1:${yield* inheritedSeedFx}`;
		const placed = yield* Effect.gen(function* () {
			const resolved = yield* resolveOutcomeTableFx({
				ownerItemId: item.id,
				origin,
				outcome,
			});
			if (resolved.roll.length === 0)
				return {
					runtime: draft,
					effects: [],
					discarded: [],
				};
			const [placement, withOutcome] = yield* applyOutcomeTableFx({
				ownershipRuntime: runtime,
				overflow: removalMode === "kill-switch" ? "discard" : undefined,
				outcome: resolved,
				runtime: draft,
			});
			return {
				runtime: withOutcome,
				effects: placement.effects,
				discarded: placement.discarded.map(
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
		draft = placed.runtime;
		outcomeEffects = placed.effects;
		outcomeDiscarded = placed.discarded;
	}
	const itemWasVisible = item.location.scope === LocationScopeEnumSchema.enum.Board;
	const replacementItemIds = outcomeEffects.flatMap((effect) =>
		effect.type === "item" ? effect.placement.spawn.map((spawned) => spawned.id) : [],
	);
	return {
		runtime: draft,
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
