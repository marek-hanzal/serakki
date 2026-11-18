import { TestEngineImageLayer } from "~test/support/layer/TestEngineImageLayer";
// @vitest-environment jsdom
import { Cause, Deferred, Effect, Exit, Fiber, Scope } from "effect";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { StartTestUids } from "~test/game-start/support/startTestConfig";
import { createDemoGameFx } from "~web/demo-game/fx/createDemoGameFx";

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

vi.mock("~web/site-playground/config/websitePlayground", () => ({
	websitePlayground: {
		packUrl: "https://fixture.invalid/pack.json",
		packHash: "0".repeat(64),
		projectId: "game:start",
	},
}));
vi.mock("~/game-pack/fx/readGamePackFx", async () => {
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
		}).pipe(Effect.provide(TestEngineImageLayer)),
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

it("joins pending presentation retirement and retains its complete failed receipt after session disposal", async () => {
	const demo = await Effect.runPromise(
		createDemoGameFx({
			spaceUid: StartTestUids.start,
			onFailureFn: () => undefined,
		}).pipe(Effect.provide(TestEngineImageLayer)),
	);
	const started = Deferred.makeUnsafe<void>();
	const release = Deferred.makeUnsafe<void>();
	const defect = new Error("Demo reader cleanup failed");
	const cause = Cause.combine(Cause.interrupt(), Cause.die(defect));
	const readerClosedFn = vi.fn();
	Effect.runSync(
		demo.game.presentation.registerFx(
			Deferred.succeed(started, undefined).pipe(
				Effect.andThen(Deferred.await(release)),
				Effect.andThen(Effect.failCause(cause)),
				Effect.ensuring(Effect.sync(readerClosedFn)),
			),
		),
	);
	const retiring = Effect.runFork(demo.game.presentation.retireFx);
	await Effect.runPromise(Deferred.await(started));
	const closing = Effect.runFork(demo.closeFx);
	try {
		expect(closing.pollUnsafe()).toBeUndefined();
		expect(demo.game.presentation.isRetiredFn()).toBe(true);
		expect(demo.game.presentation.isRetirementCompleteFn()).toBe(false);
		expect(demo.game.getStatusFn().lifecycle).toBe("prepared");
		Effect.runSync(Deferred.succeed(release, undefined));
		const exit = await Effect.runPromise(Fiber.await(closing));
		expect(Exit.isFailure(exit)).toBe(true);
		if (Exit.isFailure(exit)) {
			expect(exit.cause.reasons).toMatchObject([
				{
					_tag: "Interrupt",
					fiberId: undefined,
				},
				{
					_tag: "Die",
					defect,
				},
			]);
			expect(exit.cause.reasons.find(Cause.isDieReason)?.defect).toBe(defect);
		}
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
		Effect.runSync(Deferred.succeed(release, undefined));
		await Effect.runPromise(Fiber.await(retiring));
		await Effect.runPromise(Fiber.await(closing));
	}
});
