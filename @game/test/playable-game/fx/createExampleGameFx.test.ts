// @vitest-environment jsdom
import { Effect, Exit, Scope } from "effect";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { createExampleGameFx } from "~/playable-game/fx/createExampleGameFx";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { startTestConfig } from "~test/game-start/support/startTestConfig";
import { IdleRendererLifecycle } from "~test/support/IdleRendererLifecycle";
import { TestEngineImageLayer } from "~test/support/layer/TestEngineImageLayer";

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

it("retires the exact example presentation before closing its session", async () => {
	const scope = Effect.runSync(Scope.make());
	const resource = await Effect.runPromise(
		createExampleGameFx({
			config: prepareGameConfigFn(startTestConfig),
			simpleMode: false,
			resources: [],
			getResourceUrlFn: () => "",
		}).pipe(
			Scope.provide(scope),
			Effect.provideService(RendererLifecycle, IdleRendererLifecycle),
			Effect.provide(TestEngineImageLayer),
		),
	);
	const readerClosedFn = vi.fn(() => {
		expect(resource.game.getStatusFn().lifecycle).toBe("prepared");
	});
	Effect.runSync(resource.game.presentation.registerFx(Effect.sync(readerClosedFn)));
	try {
		await Effect.runPromise(Scope.close(scope, Exit.void));
		expect(readerClosedFn).toHaveBeenCalledOnce();
		expect(resource.game.presentation.isRetirementCompleteFn()).toBe(true);
		await expect(
			resource.game.requestFn({
				op: "board.read",
				payload: {},
			}),
		).rejects.toMatchObject({
			code: "outcome-unknown",
		});
	} finally {
		await Effect.runPromiseExit(Scope.close(scope, Exit.void));
	}
});
