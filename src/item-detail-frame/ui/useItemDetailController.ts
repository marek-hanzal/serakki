import { useAtom } from "@effect/atom-react";
import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { useCallback, useLayoutEffect, useMemo, useSyncExternalStore } from "react";

import type { GameMenuControl } from "~/game-menu/type/GameMenuControl";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import { resolveItemDetailTargetFn } from "~/item-detail-read/fn/resolveItemDetailTargetFn";
import { readItemDetailRemovalFn } from "~/item-detail-read/fn/readItemDetailRemovalFn";
import { readItemDetailSuccessorFn } from "~/item-detail-read/fn/readItemDetailSuccessorFn";
import type { ItemDetailControl } from "~/item-detail-frame/type/ItemDetailControl";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createItemDetailControllerFx } from "~/item-detail-frame/fx/createItemDetailControllerFx";
import { readSettledAsyncResultErrorFx } from "~/ui/fx/readSettledAsyncResultErrorFx";
import { useGameAudioControl } from "~/game-audio/ui/useGameAudioControl";
import { useItemDetailMusic } from "~/item-detail-frame/ui/useItemDetailMusic";
import { PresentationSfxEventEnumSchema } from "~/sfx-event/schema/PresentationSfxEventEnumSchema";

// Keep the closing Detail above the Board handoff before fading its overlay.
const boardChangeDetailExitDelayMs = 360;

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
	// Studio metadata changes replace the Game wrapper while retaining this exact session's Atom.
	const owner = useMemo(
		() => ({
			controller: RendererRuntime.runSync(createItemDetailControllerFx()),
			subscribeTransitionsFn: game.subscribeTransitionsFn,
			active: false,
		}),
		[
			game.committedTransitionAtom,
		],
	);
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
			return (
				(current.phase === "entering" || current.phase === "open") &&
				current.generation === generation &&
				current.target === target
			);
		},
		[
			canOpenFn,
			controller,
		],
	);
	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			// Retire every retained capability before settling this exact Game's close waiters.
			owner.active = false;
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
		(props?: ItemDetailControl.CloseProps) =>
			Effect.suspend(() => {
				if (!owner.active) return Effect.void;
				const phase = controller.getSnapshotFn().phase;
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
			RendererCommandRuntime.fn(
				(props: ItemDetailControl.CloseProps | undefined) => closeFx(props),
				{
					concurrent: true,
				},
			).pipe(Atom.setIdleTTL(0)),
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
		let active = true;
		let observedSpace: string | undefined;
		const unsubscribeFn = owner.subscribeTransitionsFn((transition) => {
			if (!active || !owner.active) return;
			const nextSpace = transition.runtime.currentSpace;
			if (observedSpace === undefined) {
				// The atomically captured replay seeds this listener; its events are historical.
				observedSpace = nextSpace;
				return;
			}
			const spaceChanged = nextSpace !== observedSpace;
			observedSpace = nextSpace;
			const currentBoardReset = transition.events.some(
				(event) => event.type === "space:reset" && event.space === nextSpace,
			);
			const current = controller.getSnapshotFn();
			if (current.phase === "closed") return;
			if (spaceChanged || currentBoardReset) {
				closeFn({
					restoreFocus: false,
					exitDelayMs: boardChangeDetailExitDelayMs,
				});
				return;
			}
			if (
				current.phase === "exiting" ||
				current.target.kind !== "runtime" ||
				current.target.removal !== undefined
			)
				return;
			const removal = readItemDetailRemovalFn(transition, current.target.itemId);
			if (removal === undefined) {
				const itemId = current.target.itemId;
				const previous = transition.previousRuntime?.items.find(
					(item) => item.id === itemId,
				);
				const next = transition.runtime.items.find((item) => item.id === itemId);
				if (next?.location.scope === "stack") {
					const successorItemId = readItemDetailSuccessorFn(transition, next);
					if (successorItemId === undefined)
						closeFn({
							restoreFocus: false,
						});
					else
						RendererRuntime.runSync(
							controller.openTargetFx({
								...current.target,
								itemId: successorItemId,
								preserveScroll: true,
							}),
						);
					return;
				}
				if (previous?.item.uid !== next?.item.uid) {
					// A same-identity transformation supersedes rendered controls before React observes it.
					RendererRuntime.runSync(
						controller.openTargetFx({
							...current.target,
							preserveScroll: true,
						}),
					);
				}
				return;
			}
			const successorItemId = readItemDetailSuccessorFn(transition, removal.snapshot);
			// Advance the logical target before React can batch the next replacement or removal.
			RendererRuntime.runSync(
				controller.openTargetFx({
					...current.target,
					itemId: successorItemId ?? current.target.itemId,
					preserveScroll: true,
					removal: successorItemId === undefined ? removal : undefined,
				}),
			);
		});
		return () => {
			active = false;
			unsubscribeFn();
		};
	}, [
		controller,
		owner,
		closeFn,
	]);
	const snapshot = useSyncExternalStore(
		controller.subscribeFn,
		controller.getSnapshotFn,
		controller.getSnapshotFn,
	);
	useItemDetailMusic({
		game,
		readStateFn: controller.getSnapshotFn,
		subscribeFn: controller.subscribeFn,
		isCurrentFn,
	});

	const openItemDetailFx = useCallback(
		({ itemId, origin = null }: ItemDetailControl.OpenProps) =>
			Effect.suspend(() => {
				if (!canOpenFn()) return Effect.succeed(false);
				const runtime = game.getSnapshotFn();
				const resolved = resolveItemDetailTargetFn({
					itemId,
					runtime,
				});
				if (resolved.kind === "unavailable") return Effect.succeed(false);
				return openTargetFx({
					kind: "runtime",
					itemId: resolved.itemId,
					origin: controller.readOriginFn(origin),
				});
			}),
		[
			game,
			canOpenFn,
			controller,
			openTargetFx,
		],
	);

	const openItemDefinitionDetailFx = useCallback(
		({ itemUid, origin = null }: ItemDetailControl.OpenDefinitionProps) =>
			Effect.suspend(() => {
				if (!canOpenFn()) return Effect.succeed(false);
				const item = game.config.itemById.get(itemUid);
				if (item === undefined) return Effect.succeed(false);
				return openTargetFx({
					kind: "definition",
					itemUid,
					origin: controller.readOriginFn(origin),
				});
			}),
		[
			game,
			canOpenFn,
			controller,
			openTargetFx,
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
			Effect.suspend(() =>
				owner.active ? controller.completeExitFx(generation) : Effect.void,
			),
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
