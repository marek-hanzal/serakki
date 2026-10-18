import { Cause, Effect, Exit } from "effect";
import { useEffect, useLayoutEffect, useRef } from "react";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import { useGameMenuControl } from "~/game-menu/ui/GameMenuProvider";
import { useItemDetailControl } from "~/item-detail-frame/ui/useItemDetailControl";
import { usePixiGameRuntime } from "~/game-scene/ui/PixiGameRuntime";

interface BoardRuntime {
	readonly cancelInteractionFx: Effect.Effect<void>;
	readonly setInteractionBlockedFx: (blocked: boolean) => Effect.Effect<void>;
	readonly closeFx: Effect.Effect<void>;
}

/** Owns canvas acquisition, overlay blocking and teardown for both routed board surfaces. */
export const useBoardRuntime = <Runtime extends BoardRuntime>({
	createRuntimeFx,
	game,
	onRuntimeReadyFn,
}: {
	readonly createRuntimeFx: (host: HTMLElement) => Effect.Effect<Runtime, unknown>;
	readonly game: GameEngine;
	readonly onRuntimeReadyFn?: (runtime: Runtime) => () => void;
}) => {
	const gameMenu = useGameMenuControl();
	const itemDetail = useItemDetailControl();
	const { interaction } = usePixiGameRuntime();
	const blocked = gameMenu.phase !== "closed" || itemDetail.state.phase !== "closed";
	const blockedRef = useRef(blocked);
	blockedRef.current = blocked;
	const hostRef = useRef<HTMLDivElement>(null);
	const runtimeRef = useRef<Runtime | null>(null);
	useLayoutEffect(() => {
		const host = hostRef.current;
		if (host === null) return;
		const controller = new AbortController();
		let unregisterInteractionFn: () => void = () => undefined;
		let unregisterRuntimeFn: () => void = () => undefined;
		void RendererRuntime.runPromiseExit(
			Effect.scoped(
				Effect.gen(function* () {
					const created = yield* Effect.acquireRelease(
						createRuntimeFx(host),
						(runtime) =>
							Effect.sync(unregisterInteractionFn).pipe(
								Effect.ensuring(Effect.sync(unregisterRuntimeFn)),
								Effect.ensuring(
									Effect.sync(() => {
										if (runtimeRef.current === runtime)
											runtimeRef.current = null;
									}),
								),
								Effect.ensuring(runtime.closeFx),
							),
						{
							interruptible: true,
						},
					);
					runtimeRef.current = created;
					yield* created.setInteractionBlockedFx(blockedRef.current);
					unregisterInteractionFn = yield* interaction.registerFx(() =>
						RendererRuntime.runSync(created.cancelInteractionFx),
					);
					unregisterRuntimeFn = onRuntimeReadyFn?.(created) ?? (() => undefined);
					yield* Effect.never;
				}),
			),
			{
				signal: controller.signal,
			},
		).then((exit) => {
			if (Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause)) {
				if (controller.signal.aborted)
					console.error("Pixi board scene failed to close.", exit.cause);
				else game.reportCriticalFailureFn("game-presentation", exit.cause);
			}
		});
		return () => controller.abort();
	}, [
		createRuntimeFx,
		game,
		interaction,
		onRuntimeReadyFn,
	]);
	useEffect(() => {
		const runtime = runtimeRef.current;
		if (runtime !== null) RendererRuntime.runSync(runtime.setInteractionBlockedFx(blocked));
	}, [
		blocked,
	]);
	return {
		blocked,
		hostRef,
		runtimeRef,
	};
};
