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
import { selectItemsFn } from "~/item-definition/fn/selectItemsFn";
import { matchesItemSelectorFn } from "~/item-definition/fn/matchesItemSelectorFn";
import { isSameGridLocationFn } from "~/item-location/fn/isSameGridLocationFn";
import { holdItemMovementFx } from "~/item-interaction/fx/holdItemMovementFx";
import { releaseItemMovementFx } from "~/item-interaction/fx/releaseItemMovementFx";
import { readDropItemPreviewFx } from "~/item-interaction/fx/readDropItemPreviewFx";
import { dropItemFx } from "~/item-interaction/fx/dropItemFx";
import type { ItemMovementHold } from "~/item-interaction/type/ItemMovementHold";

interface Gesture {
	readonly id: number;
	readonly boardEpoch: number;
	readonly source: GameWorkerProtocolSchema.Source;
	hold: ItemMovementHold | null;
	target: GameWorkerProtocolSchema.DropTarget | null;
	targetRevision: number;
	invalidated: "source-unavailable" | "source-moved" | "board-retired" | null;
}

/** One backend gesture owns its exact hold; pointer movement only replaces a semantic target. */
export const createGameWorkerDragFx = Effect.fn("createGameWorkerDragFx")(function* ({
	session,
	config,
	readBoardEpochFn,
	dirtyFn,
	failFn,
}: {
	readonly session: GameSession;
	readonly config: GameConfig;
	readonly readBoardEpochFn: () => number;
	readonly dirtyFn: () => void;
	readonly failFn: (cause: unknown) => void;
}) {
	const releases = yield* FiberSet.make<void, never>();
	const runReleaseFn = yield* FiberSet.runtime(releases)();
	let gesture: Gesture | null = null;
	let retiredThrough = -1;

	const releaseFx = (value: Gesture) =>
		Effect.suspend(() => {
			const hold = value.hold;
			value.hold = null;
			return hold === null ? Effect.void : session.runFx(releaseItemMovementFx(hold));
		});
	const releaseFn = (value: Gesture) =>
		runReleaseFn(
			releaseFx(value).pipe(Effect.catchCause((cause) => Effect.sync(() => failFn(cause)))),
		);
	const cancelFn = (gestureId: number) => {
		retiredThrough = Math.max(retiredThrough, gestureId);
		if (gesture?.id !== gestureId) return;
		const previous = gesture;
		gesture = null;
		releaseFn(previous);
		dirtyFn();
	};
	const cancelFx = (gestureId: number) =>
		Effect.sync(() => cancelFn(gestureId)).pipe(Effect.andThen(FiberSet.awaitEmpty(releases)));
	const followFn = (runtime: RuntimeSchema.Type) => {
		if (gesture === null || gesture.invalidated !== null) return;
		const source = runtime.items.find(({ id }) => id === gesture?.source.itemId);
		const selected = gesture;
		const reason = match({
			epoch: selected.boardEpoch === readBoardEpochFn(),
			source,
		})
			.returnType<Gesture["invalidated"]>()
			.with(
				{
					epoch: false,
				},
				() => "board-retired",
			)
			.with(
				{
					source: {
						location: {
							scope: "board",
						},
					},
				},
				({ source }) =>
					isSameGridLocationFn({
						left: source.location,
						right: selected.source.location,
					})
						? null
						: "source-moved",
			)
			.with(
				{
					source: P._,
				},
				() => "source-unavailable",
			)
			.exhaustive();
		if (reason === null) return;
		gesture.invalidated = reason;
		releaseFn(gesture);
		dirtyFn();
	};
	const beginFx = (
		payload: GameWorkerProtocolSchema.Source & {
			gestureId: number;
			boardEpoch: number;
		},
		onCommitFn: () => boolean,
	) =>
		Effect.uninterruptibleMask((restoreFx) =>
			Effect.gen(function* () {
				if (payload.gestureId <= retiredThrough) return false;
				if (gesture !== null)
					return yield* Effect.fail({
						code: "gesture-busy",
						message: "Another gesture owns movement.",
					} satisfies GameWorkerErrorSchema.Type);
				if (
					payload.boardEpoch !== readBoardEpochFn() ||
					payload.location.space !== session.getSnapshotFn().currentSpace
				)
					return yield* Effect.fail({
						code: "retired-view",
						message: "The drag belongs to a retired Board.",
					} satisfies GameWorkerErrorSchema.Type);
				const value: Gesture = {
					id: payload.gestureId,
					boardEpoch: payload.boardEpoch,
					source: payload,
					hold: null,
					target: null,
					targetRevision: 0,
					invalidated: null,
				};
				gesture = value;
				const hold = yield* restoreFx(
					session.runFx(
						protectGameWorkerCommitFx(
							holdItemMovementFx({
								itemId: payload.itemId,
								revision: payload.revision,
								location: payload.location,
							}),
							onCommitFn,
						),
					),
				).pipe(Effect.onError(() => Effect.sync(() => cancelFn(value.id))));
				value.hold = hold;
				if (
					hold === null ||
					gesture !== value ||
					value.invalidated !== null ||
					value.id <= retiredThrough
				) {
					if (gesture === value) gesture = null;
					yield* releaseFx(value);
					dirtyFn();
					return false;
				}
				dirtyFn();
				return true;
			}),
		);
	const setTargetFn = (payload: GameWorkerProtocolSchema.DragTarget) => {
		if (gesture?.id !== payload.gestureId || gesture.invalidated !== null) return;
		if (gesture.target !== null && payload.targetRevision <= gesture.targetRevision) return;
		gesture.target = payload.target;
		gesture.targetRevision = payload.targetRevision;
		dirtyFn();
	};
	const dropFx = (
		gestureId: number,
		target: GameWorkerProtocolSchema.DropTarget,
		onCommitFn: () => boolean,
	) =>
		Effect.gen(function* () {
			const value = gesture;
			if (
				value === null ||
				value.id !== gestureId ||
				value.invalidated !== null ||
				value.hold === null
			)
				return yield* Effect.fail({
					code: "gesture-retired",
					message: "The gesture no longer owns its source.",
				} satisfies GameWorkerErrorSchema.Type);
			const source = session
				.getSnapshotFn()
				.items.find(({ id }) => id === value.source.itemId);
			const command = dropItemFx({
				sourceItemId: value.source.itemId,
				sourceLocation: value.source.location,
				sourceRevision: source?.revision ?? value.source.revision,
				movementHoldId: value.hold.holdId,
				target,
			});
			return yield* session.runFx(protectGameWorkerCommitFx(command, onCommitFn));
		}).pipe(Effect.ensuring(cancelFx(gestureId)));
	const readAssistanceFn = (
		runtime: RuntimeSchema.Type,
		source: RuntimeSchema.Type["items"][number],
	) => {
		const clearItemIds: string[] = [];
		if (runtime.simpleMode !== true)
			return {
				enabled: false,
				clearItemIds,
			};
		const targets = new Set<string>();
		for (const rule of source.item.interactions ?? []) {
			if (rule.on === "receive") continue;
			for (const item of selectItemsFn({
				items: [
					...config.itemById.values(),
				],
				selector: rule.selector,
			}))
				targets.add(item.uid);
		}
		for (const item of runtime.items) {
			if (item.location.scope !== "board" || item.location.space !== runtime.currentSpace)
				continue;
			const receivesTransport = item.item.interactions?.some(
				(rule) =>
					rule.on === "receive" &&
					matchesItemSelectorFn({
						item: source.item,
						selector: rule.selector,
					}),
			);
			if (item.id === source.id || targets.has(item.item.uid) || receivesTransport)
				clearItemIds.push(item.id);
		}
		return {
			enabled: true,
			clearItemIds,
		};
	};
	const readViewFx = (runtime: RuntimeSchema.Type) => {
		// Capture the lease with the publication snapshot, before any projection can yield.
		const value =
			gesture === null
				? null
				: {
						...gesture,
					};
		return Effect.gen(function* () {
			if (value === null) return null;
			if (value.invalidated !== null)
				return {
					gestureId: value.id,
					state: "invalidated",
					reason: value.invalidated,
				} satisfies GameViewSchema.Drag;
			const source = runtime.items.find(({ id }) => id === value.source.itemId);
			if (source === undefined) return null;
			const preview =
				value.target === null
					? null
					: yield* readDropItemPreviewFx({
							sourceItemId: source.id,
							sourceRevision: source.revision,
							sourceLocation: value.source.location,
							target: value.target,
						}).pipe(
							Effect.provideService(RuntimeFx, {
								read: Effect.succeed(runtime),
							}),
							Effect.provideService(GameConfigFx, config),
						);
			return {
				gestureId: value.id,
				state: "active",
				targetRevision: value.targetRevision,
				preview,
				assistance: readAssistanceFn(runtime, source),
			} satisfies GameViewSchema.Drag;
		});
	};
	const closeFx = Effect.sync(() => {
		if (gesture !== null) cancelFn(gesture.id);
	}).pipe(Effect.andThen(FiberSet.awaitEmpty(releases)));
	return {
		beginFx,
		cancelFn,
		cancelFx,
		dropFx,
		setTargetFn,
		followFn,
		readViewFx,
		closeFx,
	};
});
