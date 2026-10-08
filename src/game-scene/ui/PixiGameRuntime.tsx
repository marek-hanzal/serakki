import {
	createContext,
	type PropsWithChildren,
	useContext,
	useEffect,
	useMemo,
	useRef,
} from "react";
import { Cause, Effect, Exit } from "effect";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import {
	createGameInteractionControlFx,
	type GameInteractionControl,
} from "~/tile-interaction/fx/createGameInteractionControlFx";
import { createTextureStoreFx, type TextureStore } from "~/tile-rendering/fx/createTextureStoreFx";

interface GameRuntimeCapabilities {
	readonly interaction: GameInteractionControl;
	readonly textures: TextureStore;
}

const PixiGameRuntimeContext = createContext<GameRuntimeCapabilities | undefined>(undefined);

/**
 * Owns route-local capabilities that must survive Board scene lifetime.
 *
 * Individual scene runtimes still own their canvases, actors, and subscriptions. The deferred
 * cleanup prevents a React development remount from disposing capabilities that the surviving
 * provider generation still uses.
 */
export const PixiGameProvider = ({ children }: PropsWithChildren) => {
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
	const effectGeneration = useRef(0);
	const mountedOwnerRef = useRef<AbortController | undefined>(undefined);
	useEffect(() => {
		const generation = ++effectGeneration.current;
		if (mountedOwnerRef.current === undefined) {
			const controller = new AbortController();
			mountedOwnerRef.current = controller;
			void RendererRuntime.runPromiseExit(
				Effect.scoped(
					Effect.gen(function* () {
						yield* Effect.acquireRelease(Effect.void, () =>
							interaction.closeFx.pipe(
								Effect.ensuring(textures.closeFx.pipe(Effect.orDie)),
							),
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
		interaction,
		textures,
	]);
	return (
		<PixiGameRuntimeContext.Provider value={capabilities}>
			{children}
		</PixiGameRuntimeContext.Provider>
	);
};

/** Reads route-local capabilities shared by otherwise independent Pixi scenes. */
export const usePixiGameRuntime = () => {
	const runtime = useContext(PixiGameRuntimeContext);
	if (runtime === undefined) {
		throw new Error("Pixi Game runtime is unavailable outside its provider.");
	}
	return runtime;
};
