import { isItemAvailableFn } from "~/game-runtime/fn/isItemAvailableFn";
import { Effect, FiberSet } from "effect";
import { match, P } from "ts-pattern";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { GameSession } from "~/game-session/type/GameSession";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import type { GameWorkerErrorSchema } from "~/game-worker/schema/GameWorkerErrorSchema";
import { protectGameWorkerCommitFx } from "~/game-worker/fx/protectGameWorkerCommitFx";
import { GameWorkerShadowIntentFx } from "~/game-worker-shadow/context/GameWorkerShadowIntentFx";
import { matchesItemSelectorFn } from "~/item-definition/fn/matchesItemSelectorFn";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { isSameGridLocationFn } from "~/item-location/fn/isSameGridLocationFn";
import { holdItemFx } from "~/item-interaction/fx/holdItemFx";
import { releaseItemHoldFx } from "~/item-interaction/fx/releaseItemHoldFx";
import { readDropItemPreviewFx } from "~/item-interaction/fx/readDropItemPreviewFx";
import { dropItemFx } from "~/item-interaction/fx/dropItemFx";
import type { ItemHold } from "~/item-interaction/type/ItemHold";
import type { DropItemResult } from "~/item-interaction/type/DropItemResult";
import type { DropItemCommand } from "~/item-interaction/type/DropItemCommand";

interface Interaction {
	readonly id: number;
	readonly source: GameWorkerProtocolSchema.BoardItem;
	hold: ItemHold | null;
	target: GameWorkerProtocolSchema.InteractionDestination | null;
	targetRevision: number;
	invalidated: "source-unavailable" | "source-moved" | null;
}

export namespace createGameWorkerInteractionFx {
	export interface ViewSnapshot {
		readonly hold: ItemHold | null;
		readonly id: number;
		readonly source: GameWorkerProtocolSchema.BoardItem;
		readonly target: GameWorkerProtocolSchema.InteractionDestination | null;
		readonly targetRevision: number;
		readonly invalidated: "source-unavailable" | "source-moved" | null;
	}

	export interface ViewReader {
		readonly captureViewFn: () => ViewSnapshot | null;
		readonly readViewFx: (
			runtime: RuntimeSchema.Type,
			value: ViewSnapshot | null,
		) => Effect.Effect<GameViewSchema.Interaction | null, unknown>;
	}

	export interface Output extends ViewReader {
		readonly startFx: (
			payload: GameWorkerProtocolSchema.BoardItem & {
				readonly interactionId: number;
			},
			onCommitFn: () => boolean,
		) => Effect.Effect<boolean, unknown>;
		readonly cancelFn: (interactionId: number) => void;
		readonly cancelFx: (interactionId: number) => Effect.Effect<void>;
		readonly executeFx: (
			payload: GameWorkerProtocolSchema.InteractionExecution,
			onCommitFn: () => boolean,
		) => Effect.Effect<DropItemResult, unknown>;
		readonly setTargetFn: (payload: GameWorkerProtocolSchema.InteractionTarget) => void;
		readonly followFn: (runtime: RuntimeSchema.Type) => void;
		readonly closeFx: Effect.Effect<void>;
	}
}

/** One pending item operation owns its exact source and Item hold, independently of input and presentation. */
export const createGameWorkerInteractionFx = Effect.fn("createGameWorkerInteractionFx")(function* ({
	session,
	config,
	dirtyFn,
	failFn,
	readSimpleModeFn,
}: {
	readonly readSimpleModeFn: () => boolean;
	readonly session: GameSession;
	readonly config: GameConfig;
	readonly dirtyFn: () => void;
	readonly failFn: (cause: unknown) => void;
}) {
	const releases = yield* FiberSet.make<void, never>();
	const runReleaseFn = yield* FiberSet.runtime(releases)();
	let interaction: Interaction | null = null;
	let retiredThrough = -1;
	// Static Apply membership belongs to this Config; live candidate values never enter this slot.
	let assistanceTargets:
		| {
				readonly definition: ItemSchema.Type;
				readonly itemUids: ReadonlySet<string>;
		  }
		| undefined;

	const releaseFx = (value: Interaction) =>
		Effect.suspend(() => {
			const hold = value.hold;
			value.hold = null;
			return hold === null
				? Effect.void
				: session
						.runFx(
							releaseItemHoldFx(hold).pipe(
								Effect.provideService(GameWorkerShadowIntentFx, {
									op: "interaction.release",
									payload: hold,
								}),
							),
						)
						.pipe(Effect.catchTag("GameSessionNotRunningError", () => Effect.void));
		});
	const releaseFn = (value: Interaction) =>
		runReleaseFn(
			releaseFx(value).pipe(Effect.catchCause((cause) => Effect.sync(() => failFn(cause)))),
		);
	const cancelFn = (interactionId: number) => {
		retiredThrough = Math.max(retiredThrough, interactionId);
		if (interaction?.id !== interactionId) return;
		const previous = interaction;
		interaction = null;
		releaseFn(previous);
		dirtyFn();
	};
	const cancelFx = (interactionId: number) =>
		Effect.sync(() => cancelFn(interactionId)).pipe(
			Effect.andThen(FiberSet.awaitEmpty(releases)),
		);
	const followFn = (runtime: RuntimeSchema.Type) => {
		if (interaction === null || interaction.invalidated !== null) return;
		const selected = interaction;
		const source = runtime.items.find(
			({ id, item }) => id === selected.source.itemId && item.uid === selected.source.itemUid,
		);
		const reason = match(source)
			.returnType<Interaction["invalidated"]>()
			.with(P.nonNullable, (source) => {
				if (
					!isSameGridLocationFn({
						left: source.location,
						right: selected.source.location,
					})
				)
					return "source-moved";
				return selected.hold !== null && source.itemHoldId !== selected.hold.holdId
					? "source-unavailable"
					: null;
			})
			.otherwise(() => "source-unavailable");
		if (reason === null) return;
		interaction.invalidated = reason;
		releaseFn(interaction);
		dirtyFn();
	};
	const startFx = (
		payload: GameWorkerProtocolSchema.BoardItem & {
			interactionId: number;
		},
		onCommitFn: () => boolean,
	) =>
		Effect.uninterruptibleMask((restoreFx) =>
			Effect.gen(function* () {
				if (payload.interactionId <= retiredThrough) return false;
				if (interaction !== null)
					return yield* Effect.fail({
						code: "interaction-busy",
						message: "Another interaction owns the Item.",
					} satisfies GameWorkerErrorSchema.Type);
				const value: Interaction = {
					id: payload.interactionId,
					source: payload,
					hold: null,
					target: null,
					targetRevision: 0,
					invalidated: null,
				};
				interaction = value;
				const reference = {
					itemId: payload.itemId,
					itemUid: payload.itemUid,
					location: payload.location,
				};
				const hold = yield* restoreFx(
					session.runFx(
						protectGameWorkerCommitFx(holdItemFx(reference), onCommitFn).pipe(
							Effect.provideService(GameWorkerShadowIntentFx, {
								op: "interaction.hold",
								payload: reference,
							}),
						),
					),
				).pipe(Effect.onError(() => Effect.sync(() => cancelFn(value.id))));
				value.hold = hold;
				if (
					hold === null ||
					interaction !== value ||
					value.invalidated !== null ||
					value.id <= retiredThrough
				) {
					if (interaction === value) interaction = null;
					yield* releaseFx(value);
					dirtyFn();
					return false;
				}
				dirtyFn();
				return true;
			}),
		);
	const setTargetFn = (payload: GameWorkerProtocolSchema.InteractionTarget) => {
		if (interaction?.id !== payload.interactionId || interaction.invalidated !== null) return;
		if (payload.targetRevision <= interaction.targetRevision) return;
		interaction.target = payload.target;
		interaction.targetRevision = payload.targetRevision;
		dirtyFn();
	};
	const executeDropFx = (command: DropItemCommand, onCommitFn: () => boolean) =>
		session.runFx(
			protectGameWorkerCommitFx(dropItemFx(command), onCommitFn).pipe(
				Effect.provideService(GameWorkerShadowIntentFx, {
					op: "interaction.drop",
					payload: command,
				}),
			),
		);
	const executeFx = (
		payload: GameWorkerProtocolSchema.InteractionExecution,
		onCommitFn: () => boolean,
	) =>
		match(payload)
			.with(
				{
					kind: "semantic",
				},
				({ source, target }) =>
					executeDropFx(
						{
							kind: "semantic",
							source,
							target,
						},
						onCommitFn,
					),
			)
			.with(
				{
					kind: "exact",
				},
				(command) => executeDropFx(command, onCommitFn),
			)
			.with(
				{
					kind: "active",
				},
				({ interactionId, target }) =>
					Effect.gen(function* () {
						const value = interaction;
						if (
							value === null ||
							value.id !== interactionId ||
							value.invalidated !== null ||
							value.hold === null
						)
							return yield* Effect.fail({
								code: "interaction-retired",
								message: "The interaction no longer owns its source.",
							} satisfies GameWorkerErrorSchema.Type);
						return yield* executeDropFx(
							{
								kind: "semantic",
								source: {
									itemId: value.source.itemId,
									itemUid: value.source.itemUid,
									location: value.source.location,
								},
								itemHoldId: value.hold.holdId,
								target,
							},
							onCommitFn,
						);
					}).pipe(Effect.ensuring(cancelFx(interactionId))),
			)
			.exhaustive();
	const readAssistanceCandidateIdsFn = (
		runtime: RuntimeSchema.Type,
		source: RuntimeSchema.Type["items"][number],
		targets: ReadonlySet<string>,
	) => {
		const candidateItemIds: string[] = [];
		for (const item of runtime.items) {
			if (
				item.id === source.id ||
				!isItemAvailableFn(item) ||
				item.location.space !== source.location.space
			)
				continue;
			const receivesTransport = item.item.interactions?.some(
				(rule) =>
					rule.on === "receive" &&
					matchesItemSelectorFn({
						item: source.item,
						selector: rule.selector,
					}),
			);
			if (targets.has(item.item.uid) || receivesTransport) candidateItemIds.push(item.id);
		}
		return candidateItemIds;
	};
	// Capture the lease with the publication snapshot, before any projection can yield.
	const captureViewFn = (): createGameWorkerInteractionFx.ViewSnapshot | null =>
		interaction === null
			? null
			: {
					...interaction,
				};
	const readViewFx = (
		runtime: RuntimeSchema.Type,
		value: createGameWorkerInteractionFx.ViewSnapshot | null,
	) =>
		Effect.gen(function* () {
			if (value === null) return null;
			if (value.invalidated !== null)
				return {
					interactionId: value.id,
					state: "invalidated",
					reason: value.invalidated,
				} satisfies GameViewSchema.Interaction;
			const source = runtime.items.find(
				({ id, item }) => id === value.source.itemId && item.uid === value.source.itemUid,
			);
			if (source === undefined) return null;
			const preview =
				value.target === null
					? null
					: yield* readDropItemPreviewFx({
							kind: "semantic",
							source: value.source,
							itemHoldId: value.hold?.holdId,
							target: value.target,
						}).pipe(
							Effect.provideService(RuntimeFx, {
								read: Effect.succeed(runtime),
							}),
							Effect.provideService(GameConfigFx, config),
						);
			const enabled = readSimpleModeFn();
			let candidateItemIds: string[];
			if (enabled) {
				let targets = assistanceTargets;
				if (targets?.definition !== source.item) {
					const itemUids = new Set<string>();
					for (const item of config.itemById.values()) {
						if (
							source.item.interactions?.some(
								(rule) =>
									rule.on === "apply" &&
									matchesItemSelectorFn({
										item,
										selector: rule.selector,
									}),
							)
						)
							itemUids.add(item.uid);
					}
					targets = {
						definition: source.item,
						itemUids,
					};
					assistanceTargets = targets;
				}
				candidateItemIds = readAssistanceCandidateIdsFn(runtime, source, targets.itemUids);
			} else candidateItemIds = [];
			return {
				interactionId: value.id,
				state: "active",
				sourceItemId: value.source.itemId,
				targetRevision: value.targetRevision,
				preview,
				assistance: {
					enabled,
					candidateItemIds,
				},
			} satisfies GameViewSchema.Interaction;
		});
	const closeFx = Effect.sync(() => {
		assistanceTargets = undefined;
		if (interaction !== null) cancelFn(interaction.id);
	}).pipe(Effect.andThen(FiberSet.awaitEmpty(releases)));
	return {
		startFx,
		cancelFn,
		cancelFx,
		executeFx,
		setTargetFn,
		followFn,
		captureViewFn,
		readViewFx,
		closeFx,
	} satisfies createGameWorkerInteractionFx.Output;
});
