import { describe, expect, it, vi } from "vitest";
import { Cause, Deferred, Effect, Exit, Scope } from "effect";
import { type Game } from "~/installed-game/type/Game";
import { CriticalGameLifecycleError } from "~/playable-game/error/CriticalGameLifecycleError";
import { createGameEngineResourceServiceFx } from "~/installed-game/fx/createGameEngineResourceServiceFx";
import {
	createHarness,
	makeResource,
} from "~test/installed-game/service/GameEngineResourceFx.test/fixture";
describe("GameEngineResourceFx / reset and disposal", () => {
	it.each([
		"rejection",
		"defect",
		"pending-defect",
		"failed-session-defect",
	] as const)(
		"settles ordinary Scope disposal %s before releasing the remaining host",
		async (mode) => {
			const failure = new Error("ordinary disposal failure");
			const events: string[] = [];
			const started = Deferred.makeUnsafe<void>();
			const finish = Deferred.makeUnsafe<void>();
			const scope = Scope.makeUnsafe();
			await Effect.runPromise(
				Scope.addFinalizerExit(scope, () =>
					Effect.sync(() => events.push("host-released")),
				),
			);
			const resource = makeResource({
				packageId: "ordinary-disposal",
				disposeFx: Effect.sync(() => events.push("dispose")).pipe(
					Effect.andThen(Deferred.succeed(started, undefined)),
					Effect.andThen(Deferred.await(finish)),
					Effect.andThen(
						mode === "rejection" ? Effect.fail(failure) : Effect.die(failure),
					),
				),
			});
			const service = await Effect.runPromise(
				createGameEngineResourceServiceFx({
					createResourceFx: () => Effect.succeed(resource),
					clearSaveFx: () => Effect.void,
				}).pipe(Effect.provideService(Scope.Scope, scope)),
			);
			await Effect.runPromise(
				service.openFx({
					packageId: "ordinary-disposal",
				}),
			);
			const earlierFailure =
				mode === "failed-session-defect"
					? resource.markCriticalFailureFn(
							"game-runtime",
							new Error("earlier session failure"),
						)
					: undefined;
			const release =
				mode === "pending-defect"
					? Effect.runPromiseExit(service.releaseFx(resource))
					: undefined;
			if (release !== undefined) await Effect.runPromise(Deferred.await(started));
			const closing = Effect.runPromiseExit(Scope.close(scope, Exit.void));
			Effect.runSync(Deferred.succeed(finish, undefined));

			const closed = await closing;
			await release;

			expect(Exit.isFailure(closed)).toBe(mode !== "rejection");
			if (Exit.isFailure(closed)) {
				expect(closed.cause.reasons).toHaveLength(1);
				expect(Cause.squash(closed.cause)).toBe(failure);
			}
			expect(resource.getCriticalFailureFn()).toBeInstanceOf(CriticalGameLifecycleError);
			if (earlierFailure !== undefined)
				expect(resource.getCriticalFailureFn()).toBe(earlierFailure);
			expect(events).toEqual([
				"dispose",
				"host-released",
			]);
		},
	);

	it("permanently fail-stops after reset cleanup fails", async () => {
		const discard = vi.fn();
		const resource = makeResource({
			packageId: "package:reset",
			disposeWithoutSaveFx: Effect.sync(discard),
		});
		const clearFailure = new Error("clear failed");
		const clearedKeys: Array<Game["saveKey"]> = [];
		const createResourceFx = vi.fn(() => Effect.succeed(resource));
		const harness = createHarness(createResourceFx, (key) =>
			Effect.suspend(() => {
				clearedKeys.push(key);
				return Effect.fail(clearFailure);
			}),
		);
		await harness.open("package:reset");

		const firstFailure = await harness.reset(resource).catch((cause: unknown) => cause);
		expect(firstFailure).toBeInstanceOf(CriticalGameLifecycleError);
		expect(firstFailure).toMatchObject({
			operation: "game-reset",
			cause: clearFailure,
		});
		expect(harness.current()).toMatchObject({
			_tag: "Broken",
			error: firstFailure,
			frozen: null,
		});
		expect(() => resource.assertUsableFn()).toThrow(firstFailure);

		await expect(harness.reset(resource)).rejects.toBe(firstFailure);
		await expect(harness.release(resource)).rejects.toBe(firstFailure);
		await expect(harness.open("package:reset")).rejects.toBe(firstFailure);
		await expect(harness.open("package:other")).rejects.toBe(firstFailure);
		await expect(harness.close()).resolves.toEqual({
			type: "finalization-failed",
			cause: firstFailure,
		});
		expect(discard).toHaveBeenCalledOnce();
		expect(clearedKeys).toEqual([
			resource.game.saveKey,
		]);
		expect(createResourceFx).toHaveBeenCalledOnce();
	});
});
