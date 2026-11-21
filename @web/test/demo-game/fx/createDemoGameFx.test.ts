import { TestEngineImageLayer } from "~test/support/layer/TestEngineImageLayer";
// @vitest-environment jsdom
import { Effect, Exit, Scope } from "effect";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { StartTestUids } from "~test/game-start/support/startTestConfig";
import { createDemoGameFx } from "~web/demo-game/fx/createDemoGameFx";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { createBrowserRendererLifecycleFx } from "~web/website-runtime/fx/createBrowserRendererLifecycleFx";

let transportScope: Scope.Closeable;
beforeEach(async () => {
	transportScope = Effect.runSync(Scope.make());
	const transport = await Effect.runPromise(
		createGameWorkerTransportFixtureFx().pipe(Scope.provide(transportScope)),
	);
	vi.stubGlobal("Worker", transport.Worker);
});
afterEach(async () => {
	await Effect.runPromise(Scope.close(transportScope, Exit.void));
	vi.unstubAllGlobals();
});

vi.mock("~web/site-home/constant/siteContent", () => ({
	siteContent: {
		packUrl: "https://fixture.invalid/pack.json",
		packHash: "0".repeat(64),
		projectId: "game:start",
	},
}));
vi.mock("~web/game-pack/fx/readGamePackFx", async () => {
	const { startTestConfig } = await import("~test/game-start/support/startTestConfig");
	const { Effect } = await import("effect");
	const { compileGameConfigFn } = await import("~/game-config/fn/compileGameConfigFn");
	return {
		readGamePackFx: () =>
			Effect.succeed({
				config: compileGameConfigFn(startTestConfig),
				resources: [],
			}),
	};
});

it("retires the exact demo presentation before closing its session", async () => {
	const demo = await Effect.runPromise(
		createDemoGameFx({
			spaceUid: StartTestUids.start,
			onFailureFn: () => undefined,
		}).pipe(
			Effect.provideServiceEffect(RendererLifecycle, createBrowserRendererLifecycleFx()),
			Effect.provide(TestEngineImageLayer),
		),
	);
	const readerClosedFn = vi.fn(() => {
		expect(demo.game.getStatusFn().lifecycle).toBe("prepared");
	});
	Effect.runSync(demo.game.presentation.registerFx(Effect.sync(readerClosedFn)));
	try {
		await Effect.runPromise(demo.closeFx);
		expect(readerClosedFn).toHaveBeenCalledOnce();
		expect(demo.game.presentation.isRetirementCompleteFn()).toBe(true);
		await expect(
			demo.game.requestFn({
				op: "board.read",
				payload: {},
			}),
		).rejects.toMatchObject({
			code: "outcome-unknown",
		});
	} finally {
		await Effect.runPromiseExit(demo.closeFx);
	}
});
