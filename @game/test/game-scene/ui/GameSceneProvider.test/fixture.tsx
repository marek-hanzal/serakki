import { Effect, Layer } from "effect";
import type { Texture } from "three/webgpu";
import { StrictMode, act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, beforeEach, vi } from "vitest";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameEngineProvider } from "~/game-presentation/ui/GameEngineProvider";
import type { GameSceneRuntimeContext } from "~/game-scene/context/GameSceneRuntimeContext";
import { GameSceneProvider } from "~/game-scene/ui/GameSceneProvider";
import { useGameSceneRuntime } from "~/game-scene/ui/useGameSceneRuntime";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import type { GameEngineResource } from "~/playable-game/type/GameEngineResource";
import { syntheticGameConfig } from "~test/game-config/support/syntheticConfig";
import { createGameWorkerClientFixture } from "~test/game-presentation/support/createGameWorkerClientFixture";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const config = prepareGameConfigFn(syntheticGameConfig);
const resources: GameEngineResource[] = [];
const roots: Array<ReturnType<typeof createRoot>> = [];
const retiredBitmaps = new WeakSet<object>();
export const retireBitmapFn = (bitmap: ImageBitmap) => {
	retiredBitmaps.add(bitmap);
};
export const isTextureReleasedFn = (texture: Texture) => {
	const image: unknown = texture.image;
	return typeof image === "object" && image !== null && retiredBitmaps.has(image);
};
export const releaseBitmap = vi.fn<(bitmap: ImageBitmap) => void>();

// Capabilities need no host service; shutdown is the runtime's own Scope closure.
beforeAll(() => Effect.runSync(RendererRuntime.installFx(Layer.empty)));
beforeEach(() => {
	releaseBitmap.mockReset().mockImplementation(retireBitmapFn);
	// Texture and cache ownership stay real. The browser supplies the bitmap and its release.
	vi.stubGlobal("createImageBitmap", async () => {
		const bitmap: ImageBitmap = {
			width: 4,
			height: 4,
			close: () => releaseBitmap(bitmap),
		};
		return bitmap;
	});
});
afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	for (const resource of resources.splice(0))
		await Effect.runPromiseExit(resource.game.disposeWithoutSaveFx);
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});
afterAll(() => RendererRuntime.dispose());

/** A real Game resource over a scripted Worker client: presentation and failure ownership stay canonical. */
export const createResourceFn = () => {
	const { client } = createGameWorkerClientFixture();
	const resource = Effect.runSync(
		createGameEngineResourceFx({
			...client,
			config,
			resources: [],
			getResourceUrlFn: (uid) => String(uid),
			disposeFx: Effect.promise(() => client.closeFn("flush")),
			disposeWithoutSaveFx: Effect.promise(() => client.closeFn("discard")),
		}),
	);
	resources.push(resource);
	return resource;
};

export const createSurfaceFn = () => {
	const root = createRoot(document.createElement("div"));
	roots.push(root);
	const capabilities = new Map<GameEngine, GameSceneRuntimeContext.Value>();
	const Probe = ({ game }: { readonly game: GameEngine }) => {
		capabilities.set(game, useGameSceneRuntime());
		return null;
	};
	return {
		renderFn: (games: GameEngine[]) =>
			root.render(
				<StrictMode>
					{games.map((game) => (
						<GameEngineProvider
							key={game.sessionId}
							game={game}
						>
							<GameSceneProvider>
								<Probe game={game} />
							</GameSceneProvider>
						</GameEngineProvider>
					))}
				</StrictMode>,
			),
		readCapabilitiesFn: (game: GameEngine) => {
			const value = capabilities.get(game);
			if (value === undefined) throw new Error("Missing provider capabilities.");
			return value;
		},
	};
};
