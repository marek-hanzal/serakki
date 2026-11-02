import { Effect, Layer, SubscriptionRef } from "effect";
import { Assets, Texture, TextureSource } from "pixi.js";
import { StrictMode, act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, beforeEach, vi } from "vitest";

import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { createBrowserRendererLifecycleFx } from "~/application-runtime/fx/createBrowserRendererLifecycleFx";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameEngineProvider } from "~/game-presentation/ui/GameEngineProvider";
import type { PixiGameRuntimeContext } from "~/game-scene/context/PixiGameRuntimeContext";
import { PixiGameProvider } from "~/game-scene/ui/PixiGameProvider";
import { usePixiGameRuntime } from "~/game-scene/ui/usePixiGameRuntime";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { StudioBoardGameResource } from "~/studio-board/service/StudioBoardGameResource";
import { createMemoryStudioLayerFx } from "~/studio-entry/fx/createMemoryStudioLayerFx";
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
let originalParsers: typeof Assets.loader.parsers;
export const parser = {
	id: "texture",
	load: async () =>
		new Texture({
			source: new TextureSource({
				width: 4,
				height: 4,
			}),
		}),
	unload: vi.fn<(texture: Texture) => Promise<void>>(),
};

beforeAll(async () => {
	const studio = await Effect.runPromise(
		createMemoryStudioLayerFx({
			projects: [
				project,
			],
			createObjectUrlFn: () => "blob:unused",
			revokeObjectUrlFn: () => undefined,
		}),
	);
	Effect.runSync(
		RendererRuntime.installFx(
			studio.pipe(
				Layer.provideMerge(
					Layer.mergeAll(
						Layer.effect(RendererLifecycle, createBrowserRendererLifecycleFx()),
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
	await Assets.init({
		skipDetections: true,
	});
	originalParsers = [
		...Assets.loader.parsers,
	];
});
beforeEach(() => {
	// Keep native Assets cache/unload; replace only decoding and the destructor fault boundary.
	parser.unload.mockReset().mockImplementation(async (texture) => texture.destroy(true));
	Assets.loader.parsers.splice(0, Assets.loader.parsers.length, parser);
});
afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	await Effect.runPromiseExit(owner.releaseCurrentFx);
	for (const resource of resources.splice(0))
		await Effect.runPromiseExit(resource.game.disposeWithoutSaveFx);
	Assets.loader.parsers.splice(0, Assets.loader.parsers.length, ...originalParsers);
});
afterAll(async () => {
	await Effect.runPromiseExit(RendererRuntime.disposeEffect);
	RendererAtomRegistry.dispose();
});

export const readOwnerFn = () => owner;
export const acquireBoardFn = async () => {
	await Effect.runPromise(owner.syncFx(project));
	await Effect.runPromise(owner.setModeFx("manual"));
	const state = SubscriptionRef.getUnsafe(owner.state);
	if (state.type !== "ready") throw new Error("Canonical Board missing.");
	return state.resource;
};

export const createSurfaceFn = () => {
	const root = createRoot(document.createElement("div"));
	roots.push(root);
	const capabilities = new Map<GameEngine, PixiGameRuntimeContext.Value>();
	const Probe = ({ game }: { readonly game: GameEngine }) => {
		capabilities.set(game, usePixiGameRuntime());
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
							<PixiGameProvider>
								<Probe game={game} />
							</PixiGameProvider>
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
