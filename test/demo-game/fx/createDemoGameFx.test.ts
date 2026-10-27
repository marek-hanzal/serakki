import { Cause, Deferred, Effect, Exit, Fiber } from "effect";
import { expect, it, vi } from "vitest";
import { createDemoGameFx } from "~/demo-game/fx/createDemoGameFx";

vi.mock("~/site-playground/config/websitePlayground", () => ({
	websitePlayground: {
		packUrl: "https://fixture.invalid/pack.json",
		packHash: "0".repeat(64),
		projectId: "game:start",
	},
}));
vi.mock("~/game-pack/fx/readGamePackFx", async () => {
	const { startTestConfig } = await import("~test/game-start/support/startTestConfig");
	const { Effect } = await import("effect");
	return {
		readGamePackFx: () =>
			Effect.succeed({
				config: startTestConfig,
				resources: [],
			}),
	};
});

it("retires the exact demo presentation before closing its session", async () => {
	const demo = await Effect.runPromise(
		createDemoGameFx({
			templateUid: "start",
			onFailureFn: () => undefined,
		}),
	);
	const readerClosedFn = vi.fn(() => {
		expect(demo.game.readFn(Effect.void)._tag).toBe("Success");
	});
	Effect.runSync(demo.game.presentation.registerFx(Effect.sync(readerClosedFn)));
	try {
		await Effect.runPromise(demo.closeFx);
		expect(readerClosedFn).toHaveBeenCalledOnce();
		expect(demo.game.presentation.isRetirementCompleteFn()).toBe(true);
		const afterClose = demo.game.readFn(Effect.void);
		expect(Exit.isFailure(afterClose)).toBe(true);
		if (Exit.isFailure(afterClose))
			expect(Cause.findErrorOption(afterClose.cause)).toMatchObject({
				_tag: "Some",
				value: {
					state: "disposed",
				},
			});
	} finally {
		await Effect.runPromiseExit(demo.closeFx);
	}
});

it("joins pending presentation retirement and retains its complete failed receipt after session disposal", async () => {
	const demo = await Effect.runPromise(
		createDemoGameFx({
			templateUid: "start",
			onFailureFn: () => undefined,
		}),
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
		expect(demo.game.readFn(Effect.void)._tag).toBe("Success");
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
		const afterClose = demo.game.readFn(Effect.void);
		expect(Exit.isFailure(afterClose)).toBe(true);
		if (Exit.isFailure(afterClose))
			expect(Cause.findErrorOption(afterClose.cause)).toMatchObject({
				_tag: "Some",
				value: {
					state: "disposed",
				},
			});
	} finally {
		Effect.runSync(Deferred.succeed(release, undefined));
		await Effect.runPromise(Fiber.await(retiring));
		await Effect.runPromise(Fiber.await(closing));
	}
});
