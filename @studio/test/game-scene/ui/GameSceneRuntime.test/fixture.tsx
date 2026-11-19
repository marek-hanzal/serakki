import { IdleRendererLifecycle } from "~test/support/IdleRendererLifecycle";
import { Effect, Layer, SubscriptionRef } from "effect";
import type { Texture } from "three/webgpu";
import { StrictMode, act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, beforeEach, vi } from "vitest";

import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameEngineProvider } from "~/game-presentation/ui/GameEngineProvider";
import type { GameSceneRuntimeContext } from "~/game-scene/context/GameSceneRuntimeContext";
import { GameSceneProvider } from "~/game-scene/ui/GameSceneProvider";
import { useGameSceneRuntime } from "~/game-scene/ui/useGameSceneRuntime";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { StudioBoardGameResource } from "~studio/studio-board/service/StudioBoardGameResource";
import { StudioSessionLayer } from "~studio/authoring-session/layer/StudioSessionLayer";
import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import { createTickFailureTestConfig } from "~test/game-tick/support/createTickFailureTestConfig";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const config = prepareGameConfigFn(createTickFailureTestConfig());
export const project: ProjectPayloadSchema.Type = {
	projectId: config.meta.id,
	title: config.meta.title,
	version: {
		major: 1,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: 1,
	revision: 1,
	config,
	resources: [],
};
export const resources: StudioBoardGameResource.Resource[] = [];
const roots: Array<ReturnType<typeof createRoot>> = [];
let owner: StudioBoardGameResource;
const retiredBitmaps = new WeakSet<object>();
export const retireBitmapFn = (bitmap: ImageBitmap) => {
	retiredBitmaps.add(bitmap);
};
export const isTextureReleasedFn = (texture: Texture) => {
	const image: unknown = texture.image;
	return typeof image === "object" && image !== null && retiredBitmaps.has(image);
};
export const releaseBitmap = vi.fn<(bitmap: ImageBitmap) => void>();

beforeAll(async () => {
	Effect.runSync(
		RendererRuntime.installFx(
			StudioSessionLayer.pipe(
				Layer.provideMerge(
					Layer.mergeAll(
						Layer.succeed(RendererLifecycle, IdleRendererLifecycle),
						Layer.succeed(ProjectResourceUrls, {
							openSessionFx: () =>
								Effect.succeed({
									readUrlFn: ({ resourceUid }) => `memory:${resourceUid}`,
								}),
						}),
						Layer.succeed(ApplicationDiagnostics, {
							writeApplicationLogFx: () => Effect.void,
							writeDiagnosticRecordFx: () => Effect.void,
						}),
					),
				),
			),
		),
	);
	owner = await RendererRuntime.runPromise(StudioBoardGameResource);
});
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
	await Effect.runPromiseExit(owner.releaseCurrentFx);
	for (const resource of resources.splice(0))
		await Effect.runPromiseExit(resource.game.disposeWithoutSaveFx);
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});
afterAll(async () => {
	await Effect.runPromiseExit(RendererRuntime.disposeEffect);
	RendererAtomRegistry.dispose();
});

export const readOwnerFn = () => owner;
export const acquireBoardFn = async () => {
	await Effect.runPromise(owner.syncFx(project));
	const state = SubscriptionRef.getUnsafe(owner.state);
	if (state.type !== "ready") throw new Error("Canonical Board missing.");
	await Effect.runPromise(owner.setModeFx("manual", state.resource.game));
	return state.resource;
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
