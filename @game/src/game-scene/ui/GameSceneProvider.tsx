import { createClientOnlyFn } from "@tanstack/react-start";
import { GameSceneRuntimeContext } from "~/game-scene/context/GameSceneRuntimeContext";
import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import { type PropsWithChildren, useLayoutEffect, useMemo, useRef } from "react";
import { Cause, Deferred, Effect, Exit } from "effect";

import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { createGameInteractionControlFx } from "~/tile-interaction/fx/createGameInteractionControlFx";
import { createTextureStoreFx } from "~/tile-rendering/fx/createTextureStoreFx";

/**
 * Owns route-local capabilities that must survive Board scene lifetime.
 *
 * Individual scene runtimes still own their canvases, actors, and subscriptions. The deferred
 * cleanup prevents a React development remount from disposing capabilities that the surviving
 * provider generation still uses.
 */
const useGameSceneCapabilities = (): GameSceneRuntimeContext.Value => {
	const game = useGameEngine();
	const { presentation } = game;
	const interaction = useMemo(
		() => RendererRuntime.runSync(createGameInteractionControlFx()),
		[],
	);
	const textures = useMemo(() => RendererRuntime.runSync(createTextureStoreFx()), []);
	const capabilities = useMemo(
		() => ({
			interaction,
			textures,
		}),
		[
			interaction,
			textures,
		],
	);
	const closeFx = useMemo(
		() => interaction.closeFx.pipe(Effect.ensuring(textures.closeFx.pipe(Effect.orDie))),
		[
			interaction,
			textures,
		],
	);
	const effectGeneration = useRef(0);
	const mountedOwnerRef = useRef<AbortController | undefined>(undefined);
	useLayoutEffect(() => {
		const generation = ++effectGeneration.current;
		if (mountedOwnerRef.current === undefined) {
			const controller = new AbortController();
			mountedOwnerRef.current = controller;
			// Retirement joins this mount's Scope even when React has already started its cleanup.
			const settled = Deferred.makeUnsafe<void>();
			let unregisterFn: (() => void) | null = null;
			const retireFx = Effect.sync(() => controller.abort()).pipe(
				Effect.andThen(Deferred.await(settled)),
			);
			void RendererRuntime.runPromiseExit(
				Effect.scoped(
					Effect.gen(function* () {
						unregisterFn = yield* Effect.acquireRelease(
							presentation.registerFx(retireFx),
							() => closeFx,
						);
						if (unregisterFn !== null) yield* Effect.never;
					}),
				).pipe(
					Effect.onExit((exit) => {
						const receipt =
							Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)
								? Exit.void
								: exit;
						return Effect.sync(() => {
							if (Exit.isFailure(receipt)) {
								game.reportCriticalFailureFn("game-presentation", receipt.cause);
								console.error(
									"Game scene capabilities failed to close.",
									receipt.cause,
								);
							} else unregisterFn?.();
						}).pipe(Effect.ensuring(Deferred.done(settled, receipt)));
					}),
				),
				{
					signal: controller.signal,
				},
			);
		}
		return () => {
			queueMicrotask(() => {
				if (effectGeneration.current !== generation) return;
				mountedOwnerRef.current?.abort();
			});
		};
	}, [
		closeFx,
		game,
		presentation,
	]);
	return capabilities;
};

export const GameSceneProvider = createClientOnlyFn(({ children }: PropsWithChildren) => {
	const capabilities = useGameSceneCapabilities();
	return (
		<GameSceneRuntimeContext.Provider value={capabilities}>
			{children}
		</GameSceneRuntimeContext.Provider>
	);
});
