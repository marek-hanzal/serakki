import { Effect } from "effect";
import { afterEach, beforeEach, vi } from "vitest";
import { type InstalledGameEngineResource } from "~/installed-game/type/InstalledGameEngineResource";
import { createInstalledGameFixture } from "~test/installed-game/support/createInstalledGameFixture";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { createTestRendererRuntime } from "~test/support/createTestRendererRuntime";
type CloseListener = () => Promise<void>;

export const createResource = async (
	packageId: string,
	saveError?: Error,
): Promise<InstalledGameEngineResource> => {
	const { game } = createInstalledGameFixture({
		disposeFx: saveError === undefined ? Effect.void : Effect.fail(saveError),
		disposeWithoutSaveFx: Effect.void,
		directory: {
			packageId,
			contentHash: `content:${packageId}`,
			title: testGameDirectoryConfig.meta.title,
			version: "1.0",
			serakki: SerakkiAppVersion,
			projectRevision: 1,
			source: "user" as const,
		},
		saveKey: {
			packageId,
		},
	});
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
	vi.restoreAllMocks();
});
