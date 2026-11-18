import { describe, expect, it, vi } from "vitest";
import { Cause, Deferred, Effect, Exit, Scope } from "effect";
import { type Game } from "~/installed-game/type/Game";
import { CriticalGameLifecycleError } from "~/playable-game/error/CriticalGameLifecycleError";
import { type InstalledGameEngineResource } from "~/installed-game/type/InstalledGameEngineResource";
import { createGameEngineResourceServiceFx } from "~/installed-game/fx/createGameEngineResourceServiceFx";
import {
	createHarness,
	makeResource,
	runtimes,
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
			const lease = await Effect.runPromise(
				service
					.acquireLeaseFx({
						packageId: "ordinary-disposal",
					})
					.pipe(Effect.provideService(Scope.Scope, scope)),
			);
			await Effect.runPromise(service.adoptLeaseFx(lease));
			const earlierFailure =
				mode === "failed-session-defect"
					? resource.markCriticalFailureFn(
							"game-runtime",
							new Error("earlier session failure"),
						)
					: undefined;
			const release =
				mode === "pending-defect"
					? Effect.runPromiseExit(
							service.releaseFx({
								resource,
							}),
						)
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
		const owner = harness.startLease("package:reset");
		await harness.adopt(await owner.promise);

		const firstFailure = await harness.reset(resource).then(
			() => undefined,
			(cause: unknown) => cause,
		);
		expect(firstFailure).toBeInstanceOf(CriticalGameLifecycleError);
		expect(firstFailure).toMatchObject({
			operation: "game-reset",
			cause: clearFailure,
		});
		await expect(harness.current()).rejects.toBe(firstFailure);
		expect(() => resource.assertUsableFn()).toThrow(firstFailure);
		await expect(harness.claimForClose()).resolves.toBe(resource);

		await expect(harness.reset(resource)).rejects.toBe(firstFailure);
		await expect(harness.release(resource)).rejects.toBe(firstFailure);
		await expect(harness.recoverFailedSave("package:reset")).rejects.toBe(firstFailure);
		await expect(harness.discardFailed("package:reset")).rejects.toBe(firstFailure);
		const samePackage = harness.startLease("package:reset");
		const otherPackage = harness.startLease("package:other");
		await expect(samePackage.promise).rejects.toBe(firstFailure);
		await expect(otherPackage.promise).rejects.toBe(firstFailure);
		await expect(harness.close(resource)).resolves.toEqual({
			type: "finalization-failed",
			cause: firstFailure,
		});
		expect(discard).toHaveBeenCalledOnce();
		expect(clearedKeys).toEqual([
			resource.game.saveKey,
		]);
		expect(createResourceFx).toHaveBeenCalledOnce();
		await samePackage.close();
		await otherPackage.close();
		await owner.close();
	});
	it("claims pending creation for close and finalizes active resources on service disposal", async () => {
		const finalSave = vi.fn();
		const discard = vi.fn();
		const resource = makeResource({
			packageId: "package:first",
			disposeFx: Effect.sync(finalSave),
			disposeWithoutSaveFx: Effect.sync(discard),
		});
		const creation = Effect.runSync(Deferred.make<InstalledGameEngineResource>());
		const harness = createHarness(() => Deferred.await(creation));
		const routeLease = harness.startLease("package:first");
		void routeLease.promise.catch(() => undefined);
		const claimed = harness.claimForClose();
		Effect.runSync(Deferred.succeed(creation, resource));

		expect(await claimed).toBe(resource);
		await routeLease.close();
		expect(discard).not.toHaveBeenCalled();
		await harness.runtime.dispose();
		runtimes.splice(runtimes.indexOf(harness.runtime), 1);
		expect(finalSave).toHaveBeenCalledOnce();
		expect(discard).not.toHaveBeenCalled();
	});
	it("rolls back an interrupted close claim and disposes the last orphaned provisional resource", async () => {
		const discard = vi.fn();
		const resource = makeResource({
			packageId: "package:interrupted-close",
			disposeWithoutSaveFx: Effect.sync(discard),
		});
		const creation = Effect.runSync(Deferred.make<InstalledGameEngineResource>());
		const createResourceFx = vi.fn(() => Effect.uninterruptible(Deferred.await(creation)));
		const harness = createHarness(createResourceFx);
		const routeLease = harness.startLease("package:interrupted-close");
		void routeLease.promise.catch(() => undefined);
		await vi.waitFor(() => expect(createResourceFx).toHaveBeenCalledOnce());
		const closeClaim = harness.startCloseClaim();

		await routeLease.close();
		const interrupted = closeClaim.interrupt();
		Effect.runSync(Deferred.succeed(creation, resource));

		await interrupted;
		await closeClaim.exit;
		await vi.waitFor(() => expect(discard).toHaveBeenCalledOnce());
		expect(await harness.current()).toBeNull();
	});
	it("treats a defective pending bootstrap as no closeable resource", async () => {
		const creationGate = Effect.runSync(Deferred.make<void>());
		const harness = createHarness(() =>
			Deferred.await(creationGate).pipe(
				Effect.andThen(Effect.die(new Error("bootstrap defect"))),
			),
		);
		const routeLease = harness.startLease("package:defective-close");
		void routeLease.promise.catch(() => undefined);
		const claimed = harness.claimForClose();
		Effect.runSync(Deferred.succeed(creationGate, undefined));

		await expect(claimed).resolves.toBeNull();
		await routeLease.close();
	});
});
