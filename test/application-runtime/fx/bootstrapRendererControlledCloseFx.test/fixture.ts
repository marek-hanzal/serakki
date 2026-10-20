import { Effect } from "effect";
import { afterEach, beforeEach, vi } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { type InstalledGameEngineResource } from "~/installed-game/type/InstalledGameEngineResource";
import { type Game } from "~/installed-game/type/Game";
import { type GameSession } from "~/game-session/type/GameSession";
import { createTestGameSession } from "~test/support/createTestGameSession";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { createTestRendererRuntime } from "~test/support/createTestRendererRuntime";
type CloseListener = () => Promise<void>;

const sessions: GameSession[] = [];

export const createResource = async (
	packageId: string,
	saveError?: Error,
): Promise<InstalledGameEngineResource> => {
	const session = await createTestGameSession({
		config: prepareGameConfigFn(testGameDirectoryConfig),
		tickIntervalMs: 60_000,
		save: {
			intervalMs: 60_000,
			writeFx: () => (saveError === undefined ? Effect.void : Effect.fail(saveError)),
		},
	});
	sessions.push(session);
	const game = {
		diagnosticSessionId: crypto.randomUUID(),
		...session,
		config: prepareGameConfigFn(testGameDirectoryConfig),
		resources: [],
		getResourceUrlFn: (id: string) => id,
		manualSaveFx: Effect.void,
		listSavesFx: Effect.succeed([]),
		prepareRestoreFx: () => Effect.succeed(Effect.void),
		directory: {
			packageId,
			contentHash: `content:${packageId}`,
			title: testGameDirectoryConfig.meta.title,
			runtime: "mini" as const,
			version: "1.0",
			serakki: SerakkiAppVersion,
			projectRevision: 1,
			source: "user" as const,
		},
		saveKey: {
			packageId,
		},
	} satisfies Game;
	return Effect.runSync(createGameEngineResourceFx(game));
};

export const runtimes: Array<ReturnType<typeof createTestRendererRuntime>["rendererRuntime"]> = [];

export const createLifecycle = () => {
	let beforeClose: CloseListener | undefined;
	let beforeCloseReady: CloseListener | undefined;
	const removeBeforeClose = vi.fn();
	const removeBeforeCloseReady = vi.fn();
	return {
		lifecycle: {
			onBeforeCloseFn: (listener: CloseListener) => {
				beforeClose = listener;
				return removeBeforeClose;
			},
			onBeforeCloseReadyFn: (listener: CloseListener) => {
				beforeCloseReady = listener;
				return removeBeforeCloseReady;
			},
		},
		readBeforeClose: () => {
			if (beforeClose === undefined) throw new Error("Missing before-close listener.");
			return beforeClose;
		},
		readBeforeCloseReady: () => {
			if (beforeCloseReady === undefined) {
				throw new Error("Missing before-close-ready listener.");
			}
			return beforeCloseReady;
		},
		removeBeforeClose,
		removeBeforeCloseReady,
	};
};

export const frameHarness = () => {
	const callbacks: FrameRequestCallback[] = [];
	const requestAnimationFrame = vi
		.spyOn(window, "requestAnimationFrame")
		.mockImplementation((callback) => {
			callbacks.push(callback);
			return callbacks.length;
		});
	return {
		callbacks,
		requestAnimationFrame,
	};
};

beforeEach(() => {
	vi.useFakeTimers();
	vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
});

afterEach(async () => {
	vi.useRealTimers();
	for (const runtime of runtimes.splice(0)) await runtime.dispose();
	for (const session of sessions.splice(0)) await Effect.runPromise(session.disposeWithoutSaveFx);
	vi.restoreAllMocks();
});
