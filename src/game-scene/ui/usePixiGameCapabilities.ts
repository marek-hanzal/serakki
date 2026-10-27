import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import type { PixiGameRuntimeContext } from "~/game-scene/context/PixiGameRuntimeContext";
import { useLayoutEffect, useMemo, useRef } from "react";
import { Cause, Effect, Exit } from "effect";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createGameInteractionControlFx } from "~/tile-interaction/fx/createGameInteractionControlFx";
import { createTextureStoreFx } from "~/tile-rendering/fx/createTextureStoreFx";

/**
 * Owns route-local capabilities that must survive Board scene lifetime.
 *
 * Individual scene runtimes still own their canvases, actors, and subscriptions. The deferred
 * cleanup prevents a React development remount from disposing capabilities that the surviving
 * provider generation still uses.
 */
export const usePixiGameCapabilities = (): PixiGameRuntimeContext.Value => {
	const { presentation } = useGameEngine();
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
			void RendererRuntime.runPromiseExit(
				Effect.scoped(
					Effect.gen(function* () {
						const unregisterFn = yield* presentation.registerFx(closeFx);
						if (unregisterFn === null) {
							yield* closeFx;
							return;
						}
						yield* Effect.acquireRelease(Effect.void, () =>
							closeFx.pipe(Effect.ensuring(Effect.sync(unregisterFn))),
						);
						yield* Effect.never;
					}),
				),
				{
					signal: controller.signal,
				},
			).then((exit) => {
				if (Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause))
					console.error("Pixi Game capabilities failed to close.", exit.cause);
			});
		}
		return () => {
			queueMicrotask(() => {
				if (effectGeneration.current !== generation) return;
				mountedOwnerRef.current?.abort();
			});
		};
	}, [
		closeFx,
		presentation,
	]);
	return capabilities;
};
