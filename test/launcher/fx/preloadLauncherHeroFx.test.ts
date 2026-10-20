// @vitest-environment jsdom

import { Effect, Fiber } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { preloadLauncherHeroFx } from "~/launcher/fx/preloadLauncherHeroFx";

describe("preloadLauncherHeroFx", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("removes pending DOM listeners when the preload fiber is interrupted", async () => {
		const added = new Map<string, EventListener>();
		const removed: string[] = [];
		class PendingImage {
			complete = false;
			naturalWidth = 0;
			decoding = "auto";
			fetchPriority = "auto";
			loading = "auto";
			src = "";
			decode = vi.fn(async () => undefined);
			addEventListener(type: string, listener: EventListener) {
				added.set(type, listener);
			}
			removeEventListener(type: string) {
				removed.push(type);
				added.delete(type);
			}
		}
		vi.stubGlobal("Image", PendingImage);

		const fiber = Effect.runFork(
			preloadLauncherHeroFx({
				url: "pending.png",
			}),
		);
		await vi.waitFor(() =>
			expect([
				...added.keys(),
			]).toEqual([
				"load",
				"error",
			]),
		);
		await Effect.runPromise(Fiber.interrupt(fiber));

		expect(removed).toEqual([
			"load",
			"error",
		]);
		expect(added.size).toBe(0);
	});
});
