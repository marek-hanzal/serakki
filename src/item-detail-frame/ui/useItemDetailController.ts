import { useAtom } from "@effect/atom-react";
import { Cause, Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { useCallback, useLayoutEffect, useMemo, useSyncExternalStore } from "react";

import type { GameMenuControl } from "~/game-menu/type/GameMenuControl";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import type { GameWorkerClient } from "~/game-worker/type/GameWorkerClient";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import type { ItemDetailControl } from "~/item-detail-frame/type/ItemDetailControl";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createItemDetailControllerFx } from "~/item-detail-frame/fx/createItemDetailControllerFx";
import { readSettledAsyncResultErrorFx } from "~/ui/fx/readSettledAsyncResultErrorFx";
import { useGameAudioControl } from "~/game-audio/ui/useGameAudioControl";
import { PresentationSfxEventEnumSchema } from "~/sfx-event/schema/PresentationSfxEventEnumSchema";
import { isMatching, match, P } from "ts-pattern";

// Keep the closing Detail above the Board handoff before fading its overlay.
const boardChangeDetailExitDelayMs = 360;

interface DetailCloseRequest extends ItemDetailControl.CloseProps {
	readonly boardChange?: {
		readonly watchId: number;
		readonly boardEpoch: number;
	};
}

export namespace useItemDetailController {
	export interface Props {
		readonly game: GameEngine;
		readonly gameMenu?: GameMenuControl;
	}

	export interface Output {
		readonly control: ItemDetailControl;
	}
}

/**
 * Owns the mounted Detail target, transitions, input and engine subscriptions.
 * Engine resolvers own target availability; invoking surfaces own gesture policy.
 */
export const useItemDetailController = ({
	game,
	gameMenu,
}: useItemDetailController.Props): useItemDetailController.Output => {
	const { playSfxEventFn } = useGameAudioControl();
	// Studio metadata wrappers retain the same Worker session identity.
	const owner = useMemo(() => {
		const controller = RendererRuntime.runSync(createItemDetailControllerFx());
		const state: {
			controller: typeof controller;
			watch: GameWorkerClient.DetailWatch | undefined;
			watchBoardEpoch: number | undefined;
			requestGeneration: number;
			active: boolean;
		} = {
			controller,
			watch: undefined,
			watchBoardEpoch: undefined,
			requestGeneration: 0,
			active: false,
		};
		return state;
	}, [
		game.sessionId,
	]);
	const { controller } = owner;
	const readPhaseFn = useCallback(
		() => controller.getSnapshotFn().phase,
		[
			controller,
		],
	);
	const isMenuBlockedFn = gameMenu?.isInteractionBlockedFn;
	const subscribeMenuFn = gameMenu?.subscribeFn;
	const isCurrentFn = useCallback(
		() => owner.active,
		[
			owner,
		],
	);
	const canOpenFn = useCallback(
		() => owner.active && !game.presentation.isRetiredFn() && !(isMenuBlockedFn?.() ?? false),
		[
			owner,
			isMenuBlockedFn,
			game.presentation,
		],
	);
	const isTargetCurrentFn = useCallback(
		(target: ItemDetailControl.Target, generation: number) => {
			if (!canOpenFn()) return false;
			const current = controller.getSnapshotFn();
			return match(current)
				.with(
					{
						phase: P.union("entering", "open"),
					},
					(current) =>
						current.generation === generation &&
						current.target === target &&
						owner.watch?.watchId === target.watchId,
				)
				.otherwise(() => false);
		},
		[
			canOpenFn,
			controller,
			owner,
		],
	);
	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			// Retire every retained capability before settling this exact Game's close waiters.
			owner.active = false;
			owner.requestGeneration += 1;
			owner.watch?.closeFn();
			owner.watch = undefined;
			RendererRuntime.runSync(controller.resetFx);
		};
	}, [
		owner,
		controller,
	]);
	const openTargetFx = useCallback(
		(target: ItemDetailControl.Target) =>
			Effect.gen(function* () {
				if (!canOpenFn()) return false;
				const phase = controller.getSnapshotFn().phase;
				const opened = yield* controller.openTargetFx(target);
				if (opened && (phase === "closed" || phase === "exiting")) {
					playSfxEventFn(PresentationSfxEventEnumSchema.enum.ItemDetailOpened);
				}
				return opened;
			}),
		[
			controller,
			canOpenFn,
			playSfxEventFn,
		],
	);
	const closeFx = useCallback(
		(props?: DetailCloseRequest) =>
			Effect.suspend(() => {
				if (!owner.active) return Effect.void;
				const current = controller.getSnapshotFn();
				const boardChange = props?.boardChange;
				if (
					boardChange !== undefined &&
					!isMatching(
						{
							target: {
								watchId: boardChange.watchId,
							},
						},
						current,
					)
				)
					return Effect.void;
				// Closing the old presentation must not cancel an intent already admitted on the new Board.
				if (boardChange === undefined || owner.watchBoardEpoch !== boardChange.boardEpoch)
					owner.requestGeneration += 1;
				const phase = current.phase;
				if (phase !== "closed" && phase !== "exiting") {
					playSfxEventFn(PresentationSfxEventEnumSchema.enum.ItemDetailClosed);
				}
				return controller.closeFx(props);
			}),
		[
			controller,
			owner,
			playSfxEventFn,
		],
	);
	const closeAtom = useMemo(
		() =>
			RendererCommandRuntime.fn((props: DetailCloseRequest | undefined) => closeFx(props), {
				concurrent: true,
			}).pipe(Atom.setIdleTTL(0)),
		[
			closeFx,
		],
	);
	const [closeResult, closeFn] = useAtom(closeAtom);
	RendererRuntime.runSync(readSettledAsyncResultErrorFx(closeResult));
	useLayoutEffect(() => {
		if (subscribeMenuFn === undefined || isMenuBlockedFn === undefined) return;
		const preemptFn = () => {
			if (
				!owner.active ||
				!isMenuBlockedFn() ||
				controller.getSnapshotFn().phase === "closed"
			)
				return;
			closeFn({
				restoreFocus: false,
			});
		};
		const unsubscribeFn = subscribeMenuFn(preemptFn);
		preemptFn();
		return unsubscribeFn;
	}, [
		controller,
		owner,
		isMenuBlockedFn,
		subscribeMenuFn,
		closeFn,
	]);
	useLayoutEffect(() => {
		let observedBoardEpoch = game.getViewFn().view.board?.boardEpoch;
		const projectFn = () => {
			if (!owner.active) return;
			const { board, detail } = game.getViewFn().view;
			const boardChanged =
				board !== null &&
				observedBoardEpoch !== undefined &&
				board.boardEpoch !== observedBoardEpoch;
			if (board !== null) observedBoardEpoch = board.boardEpoch;
			if (boardChanged && owner.watchBoardEpoch !== board.boardEpoch) {
				// Retire the old pending watch before the closed presentation can short-circuit.
				owner.requestGeneration += 1;
				const watch = owner.watch;
				owner.watch = undefined;
				watch?.closeFn();
			}
			const current = controller.getSnapshotFn();
			if (current.phase === "closed") return;
			if (boardChanged) {
				if (
					owner.watch?.watchId === current.target.watchId &&
					owner.watchBoardEpoch === board.boardEpoch
				)
					return;
				closeFn({
					restoreFocus: false,
					exitDelayMs: boardChangeDetailExitDelayMs,
					boardChange: {
						watchId: current.target.watchId,
						boardEpoch: board.boardEpoch,
					},
				});
				return;
			}
			if (current.phase === "exiting" || detail?.watchId !== current.target.watchId) return;
			match({
				current: current.target,
				projected: detail.target,
			})
				.with(
					{
						projected: {
							kind: "unavailable",
						},
					},
					() =>
						closeFn({
							restoreFocus: false,
						}),
				)
				.with(
					{
						current: P.select("target", {
							kind: "runtime",
						}),
						projected: P.select(
							"projected",
							P.union(
								{
									kind: "live",
								},
								{
									kind: "removed",
								},
							),
						),
					},
					({ target, projected }) => {
						const removedAtSequence = match(projected)
							.with(
								{
									kind: "removed",
								},
								({ removedAtSequence }) => removedAtSequence,
							)
							.otherwise(() => undefined);
						if (
							target.itemId === projected.itemId &&
							target.itemUid === projected.itemUid &&
							target.removedAtSequence === removedAtSequence
						)
							return;
						// Worker follows every commit; this notification only replaces the modal's presentation identity.
						RendererRuntime.runSync(
							controller.openTargetFx({
								...target,
								itemId: projected.itemId,
								itemUid: projected.itemUid,
								removedAtSequence,
								preserveScroll: true,
							}),
						);
					},
				)
				.otherwise(() => undefined);
		};
		const unsubscribeFn = game.subscribeViewFn(projectFn);
		projectFn();
		return unsubscribeFn;
	}, [
		game,
		controller,
		owner,
		closeFn,
	]);

	const snapshot = useSyncExternalStore(
		controller.subscribeFn,
		controller.getSnapshotFn,
		controller.getSnapshotFn,
	);

	const openSelectionFx = useCallback(
		(selection: GameWorkerProtocolSchema.DetailSelection, origin: HTMLElement | null) =>
			Effect.gen(function* () {
				if (!canOpenFn()) return false;
				const generation = ++owner.requestGeneration;
				const boardEpoch = game.getViewFn().view.board?.boardEpoch;
				const retainedOrigin = controller.readOriginFn(origin);
				const previous = owner.watch;
				const watch = game.observeDetailFn(selection);
				owner.watch = watch;
				owner.watchBoardEpoch = boardEpoch;
				previous?.closeFn();
				const initial = yield* Effect.promise(() => watch.ready).pipe(
					Effect.catchCause((cause) =>
						Effect.sync(() => {
							if (
								!Cause.hasInterruptsOnly(cause) &&
								canOpenFn() &&
								boardEpoch === game.getViewFn().view.board?.boardEpoch &&
								generation === owner.requestGeneration &&
								owner.watch === watch
							)
								game.failStopFn("presentation", cause);
							return undefined;
						}),
					),
				);
				// Read the applied cache after readiness: a successor may have arrived before this continuation.
				const view = game.getViewFn().view;
				const detail = view.detail;
				if (
					// biome-ignore lint/plugin/review-long-condition: The first detail can publish only to the same request generation and watch, while the overlay can still open.
					!canOpenFn() ||
					boardEpoch !== view.board?.boardEpoch ||
					generation !== owner.requestGeneration ||
					owner.watch !== watch ||
					initial === undefined ||
					detail?.watchId !== watch.watchId
				) {
					if (owner.watch === watch) {
						watch.closeFn();
						owner.watch = undefined;
					}
					return false;
				}
				if (
					isMatching(
						{
							kind: "unavailable",
						},
						detail.target,
					)
				) {
					watch.closeFn();
					owner.watch = undefined;
					closeFn({
						restoreFocus: false,
					});
					return false;
				}
				return yield* openTargetFx(
					match(detail.target)
						.returnType<ItemDetailControl.Target>()
						.with(
							{
								kind: "definition",
							},
							({ itemUid }) => ({
								kind: "definition",
								itemUid,
								watchId: watch.watchId,
								origin: retainedOrigin,
							}),
						)
						.with(
							{
								kind: P.union("live", "removed"),
							},
							(target) => ({
								kind: "runtime",
								itemId: target.itemId,
								itemUid: target.itemUid,
								watchId: watch.watchId,
								origin: retainedOrigin,
								...match(target)
									.with(
										{
											kind: "removed",
										},
										({ removedAtSequence }) => ({
											removedAtSequence,
										}),
									)
									.otherwise(() => ({})),
							}),
						)
						.exhaustive(),
				);
			}),
		[
			game,
			canOpenFn,
			controller,
			owner,
			openTargetFx,
			closeFn,
		],
	);
	const openItemDetailFx = useCallback(
		({ itemId, origin = null }: ItemDetailControl.OpenProps) =>
			openSelectionFx(
				{
					kind: "instance",
					itemId,
				},
				origin,
			),
		[
			openSelectionFx,
		],
	);
	const openItemDefinitionDetailFx = useCallback(
		({ itemUid, origin = null }: ItemDetailControl.OpenDefinitionProps) =>
			openSelectionFx(
				{
					kind: "definition",
					itemUid,
				},
				origin,
			),
		[
			openSelectionFx,
		],
	);

	useLayoutEffect(() => {
		const onKeyDownFn = (event: KeyboardEvent) => {
			if (!owner.active) return;
			const current = controller.getSnapshotFn();
			if (event.key !== "Escape" || event.defaultPrevented || current.phase === "closed")
				return;
			event.preventDefault();
			event.stopPropagation();
			if (current.phase !== "exiting") {
				closeFn(undefined);
			}
		};
		// Foreground pickers consume Escape before this underlying modal sees it.
		window.addEventListener("keydown", onKeyDownFn);
		return () => window.removeEventListener("keydown", onKeyDownFn);
	}, [
		controller,
		owner,
		closeFn,
	]);

	const completeEnterFx = useCallback(
		(generation: number) =>
			Effect.suspend(() =>
				owner.active ? controller.completeEnterFx(generation) : Effect.void,
			),
		[
			owner,
			controller,
		],
	);
	const completeExitFx = useCallback(
		(generation: number) =>
			Effect.suspend(() => {
				if (!owner.active) return Effect.void;
				return match(controller.getSnapshotFn())
					.with(
						{
							phase: "exiting",
							generation,
						},
						({ target }) => {
							// A newer open may already own a watch while this target is still fading out.
							const watch =
								owner.watch?.watchId === target.watchId ? owner.watch : undefined;
							return controller.completeExitFx(generation).pipe(
								Effect.tap(() =>
									Effect.sync(() => {
										if (
											controller.getSnapshotFn().phase !== "closed" ||
											watch === undefined ||
											owner.watch !== watch
										)
											return;
										watch.closeFn();
										owner.watch = undefined;
									}),
								),
							);
						},
					)
					.otherwise(() => Effect.void);
			}),
		[
			owner,
			controller,
		],
	);

	const control = useMemo<ItemDetailControl>(
		() => ({
			isCurrentFn,
			isTargetCurrentFn,
			readPhaseFn,
			subscribeFn: controller.subscribeFn,
			state: snapshot,
			openItemDetailFx,
			openItemDefinitionDetailFx,
			closeAtom,
			closeFx,
			completeEnterFx,
			completeExitFx,
		}),
		[
			closeAtom,
			closeFx,
			isCurrentFn,
			isTargetCurrentFn,
			readPhaseFn,
			controller,
			completeEnterFx,
			completeExitFx,
			openItemDefinitionDetailFx,
			openItemDetailFx,
			snapshot,
		],
	);

	return {
		control,
	};
};
