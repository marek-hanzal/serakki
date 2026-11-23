import { useGameAudioControl } from "~/game-audio/ui/useGameAudioControl";
import { PresentationSfxEventEnumSchema } from "~/sfx-event/schema/PresentationSfxEventEnumSchema";
import { RegistryContext, useAtom } from "@effect/atom-react";
import { Cause, Deferred, Effect, Exit } from "effect";
import { useCallback, useContext, useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { GraphicsSettingsAtom } from "~/settings/atom/GraphicsSettingsAtom";

import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { promoteCauseFailuresFn } from "~/effect-cause/fn/promoteCauseFailuresFn";
import { TileItemActivationAtom } from "~/tile-interaction/atom/TileItemActivationAtom";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import { useGameMenuControl } from "~/game-menu/ui/useGameMenuControl";
import { useItemDetailControl } from "~/item-detail-frame/ui/useItemDetailControl";
import { createMainRuntimeFx } from "~/game-scene/fx/createMainRuntimeFx";
import { useGameSceneRuntime } from "~/game-scene/ui/useGameSceneRuntime";
import type { MainRuntime } from "~/game-scene/service/MainRuntime";

export namespace useBoardSurfaceController {
	export interface Props {
		/** UI policy deciding whether Delete or Backspace during a drag removes the dragged Item; never by default. */
		readonly canRemoveItemsFn?: () => boolean;
		/** Total padding added to each axis of the projected Board when fitting the camera. */
		readonly fitPadding?: number;
		readonly onRuntimeReadyFn?: (runtime: MainRuntime) => () => void;
		readonly reveal?: boolean;
	}

	export interface Output {
		readonly hostRef: RefObject<HTMLDivElement | null>;
		readonly pending: boolean;
	}
}

const neverFn = () => false;

/** Owns canvas acquisition, overlay blocking, activation, audio and teardown of the one Board scene. */
export const useBoardSurfaceController = ({
	canRemoveItemsFn = neverFn,
	fitPadding,
	onRuntimeReadyFn,
	reveal,
}: useBoardSurfaceController.Props): useBoardSurfaceController.Output => {
	const game = useGameEngine();
	const registry = useContext(RegistryContext);
	const graphics = useMemo(
		() => ({
			readFn: () => registry.get(GraphicsSettingsAtom),
			subscribeFn: (onChangeFn: () => void) =>
				registry.subscribe(GraphicsSettingsAtom, onChangeFn),
		}),
		[
			registry,
		],
	);
	const { playSfxEventFn } = useGameAudioControl();
	const onRejectedDropFn = useCallback(
		() => playSfxEventFn(PresentationSfxEventEnumSchema.enum.ItemDropRejected),
		[
			playSfxEventFn,
		],
	);
	const { isInteractionBlockedFn: isMenuBlockedFn, subscribeFn: subscribeMenuFn } =
		useGameMenuControl();
	const {
		openItemDetailFx,
		readPhaseFn: readDetailPhaseFn,
		subscribeFn: subscribeDetailFn,
	} = useItemDetailControl();
	const { interaction, textures } = useGameSceneRuntime();
	const [pendingOwners, activateItemFn] = useAtom(TileItemActivationAtom(game));
	const activateFn = useCallback(
		(item: TileActorItem) => {
			activateItemFn({
				item: {
					itemId: item.id,
					itemUid: item.itemUid,
					location: item.location,
				},
				onOpenFx: openItemDetailFx({
					itemId: item.id,
				}).pipe(Effect.asVoid),
			});
		},
		[
			activateItemFn,
			openItemDetailFx,
		],
	);
	const hostRef = useRef<HTMLDivElement>(null);
	useLayoutEffect(() => {
		const host = hostRef.current;
		if (host === null) return;
		const controller = new AbortController();
		// Acquisition rollback may retire the scene before its React surface unmounts.
		let released = false;
		let unsubscribeMenuFn: () => void = () => undefined;
		let unsubscribeDetailFn: () => void = () => undefined;
		let unregisterRuntimeFn: () => void = () => undefined;
		let liveRuntime: MainRuntime | undefined;
		const settled = Deferred.makeUnsafe<void, unknown>();
		// Register before acquisition: the parent must also join an aborted, still-initializing canvas.
		const unregisterSceneFn = RendererRuntime.runSync(
			interaction.registerFx({
				cancelFn: () => {
					if (!released && liveRuntime !== undefined)
						RendererRuntime.runSync(liveRuntime.cancelInteractionFx);
				},
				closeFx: Effect.sync(() => controller.abort()).pipe(
					Effect.andThen(Deferred.await(settled)),
					// Retirement has no expected failure channel; preserve every reason when promoting acquisition errors.
					Effect.catchCause((cause) => Effect.failCause(promoteCauseFailuresFn(cause))),
				),
			}),
		);
		if (unregisterSceneFn === null) return;
		void RendererRuntime.runPromiseExit(
			Effect.scoped(
				Effect.gen(function* () {
					const created = yield* Effect.acquireRelease(
						createMainRuntimeFx({
							canRemoveItemsFn,
							graphics,
							fitPadding,
							game,
							host,
							onActivateFn: activateFn,
							onRejectedDropFn,
							textures,
							reveal,
						}),
						(runtime) =>
							Effect.sync(() => {
								released = true;
							}).pipe(
								Effect.ensuring(Effect.sync(unsubscribeMenuFn)),
								Effect.ensuring(Effect.sync(unsubscribeDetailFn)),
								Effect.ensuring(Effect.sync(unregisterRuntimeFn)),
								Effect.ensuring(runtime.closeFx),
							),
						{
							interruptible: true,
						},
					);
					liveRuntime = created;
					const syncBlockedFx = Effect.suspend(() =>
						controller.signal.aborted || released
							? Effect.void
							: created.setInteractionBlockedFx(
									isMenuBlockedFn() || readDetailPhaseFn() !== "closed",
								),
					);
					const syncBlockedFn = () => {
						const exit = RendererRuntime.runSyncExit(syncBlockedFx);
						if (Exit.isFailure(exit))
							game.reportCriticalFailureFn("game-presentation", exit.cause);
					};
					// Observe exact owners; a retired callback can never update a successor scene.
					yield* Effect.sync(() => {
						unsubscribeMenuFn = subscribeMenuFn(syncBlockedFn);
						unsubscribeDetailFn = subscribeDetailFn(syncBlockedFn);
					});
					// Acquisition may have outlived several overlay transitions.
					yield* syncBlockedFx;
					if (controller.signal.aborted || released) return yield* Effect.interrupt;
					unregisterRuntimeFn = onRuntimeReadyFn?.(created) ?? (() => undefined);
					yield* Effect.never;
				}),
			),
			{
				signal: controller.signal,
			},
		).then((exit) => {
			// Notification cleanup is part of the same receipt as scene teardown.
			const finalExit = Effect.runSyncExit(
				Effect.suspend(() => exit).pipe(Effect.ensuring(Effect.sync(unregisterSceneFn))),
			);
			Effect.runSync(
				Deferred.done(
					settled,
					controller.signal.aborted &&
						Exit.isFailure(finalExit) &&
						Cause.hasInterruptsOnly(finalExit.cause)
						? Exit.void
						: finalExit,
				),
			);
			if (Exit.isFailure(finalExit) && !Cause.hasInterruptsOnly(finalExit.cause)) {
				if (controller.signal.aborted)
					console.error("Three.js board scene failed to close.", finalExit.cause);
				// An unmounted scene may finish before a parent starts waiting for its receipt.
				game.reportCriticalFailureFn("game-presentation", finalExit.cause);
			}
		});
		return () => controller.abort();
	}, [
		activateFn,
		canRemoveItemsFn,
		fitPadding,
		game,
		graphics,
		interaction,
		isMenuBlockedFn,
		onRejectedDropFn,
		onRuntimeReadyFn,
		readDetailPhaseFn,
		reveal,
		subscribeDetailFn,
		subscribeMenuFn,
		textures,
	]);
	return {
		hostRef,
		pending: pendingOwners.size > 0,
	};
};
