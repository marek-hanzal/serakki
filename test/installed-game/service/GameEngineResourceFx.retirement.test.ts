import { Cause, Deferred, Effect, Exit, Option, Scope } from "effect";
import { describe, expect, it, vi } from "vitest";
import { createGameEngineResourceServiceFx } from "~/installed-game/fx/createGameEngineResourceServiceFx";
import { type InstalledGameEngineResource } from "~/installed-game/type/InstalledGameEngineResource";
import {
	createHarness,
	makeResource,
	runtimes,
} from "~test/installed-game/service/GameEngineResourceFx.test/fixture";
describe("GameEngineResourceFx / application session retirement", () => {
	it.each([
		"defect",
		"mixed",
	] as const)(
		"retains one failed discard %s Cause and still releases the remaining host owners",
		async (mode) => {
			const defect = new Error("retirement discard defect");
			const rejection = new Error("retirement discard rejection");
			const cleanupCause =
				mode === "mixed"
					? Cause.combine(Cause.fail(rejection), Cause.die(defect))
					: Cause.die(defect);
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
				packageId: "failed-retirement",
				disposeWithoutSaveFx: Effect.sync(() => events.push("discard")).pipe(
					Effect.andThen(Deferred.succeed(started, undefined)),
					Effect.andThen(Deferred.await(finish)),
					Effect.andThen(Effect.failCause(cleanupCause)),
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
						packageId: "failed-retirement",
					})
					.pipe(Effect.provideService(Scope.Scope, scope)),
			);
			await Effect.runPromise(service.adoptLeaseFx(lease));
			const first = Effect.runPromiseExit(service.retireFx);
			await Effect.runPromise(Deferred.await(started));
			const concurrent = Effect.runPromiseExit(service.retireFx);
			await expect(
				Effect.runPromise(
					service.releaseFx({
						resource,
					}),
				),
			).rejects.toThrow("retired");
			Effect.runSync(Deferred.succeed(finish, undefined));
			const exits = await Promise.all([
				first,
				concurrent,
			]);
			const current = await Effect.runPromiseExit(service.currentFx);
			const closed = await Effect.runPromiseExit(Scope.close(scope, Exit.void));

			for (const exit of exits) {
				expect(Exit.isFailure(exit)).toBe(true);
				if (Exit.isFailure(exit)) {
					expect(exit.cause.reasons).toHaveLength(mode === "mixed" ? 2 : 1);
					expect(exit.cause.reasons.filter(Cause.isDieReason)[0]?.defect).toBe(defect);
					const failure = Cause.findErrorOption(exit.cause);
					expect(Option.isSome(failure)).toBe(mode === "mixed");
					if (Option.isSome(failure)) expect(failure.value).toBe(rejection);
				}
			}
			expect(Exit.isFailure(closed)).toBe(true);
			if (Exit.isFailure(closed)) {
				expect(Cause.hasFails(closed.cause)).toBe(false);
				expect(closed.cause.reasons).toHaveLength(1);
				const preserved = Cause.squash(closed.cause);
				if (mode === "mixed") {
					expect(Cause.isCause(preserved)).toBe(true);
					if (Cause.isCause(preserved)) {
						expect(preserved.reasons).toHaveLength(2);
						expect(preserved.reasons.filter(Cause.isFailReason)[0]?.error).toBe(
							rejection,
						);
						expect(preserved.reasons.filter(Cause.isDieReason)[0]?.defect).toBe(defect);
					}
				} else expect(preserved).toBe(defect);
			}
			expect(Exit.isFailure(current)).toBe(true);
			if (Exit.isFailure(current)) {
				const failure = Cause.findErrorOption(current.cause);
				expect(Option.isSome(failure)).toBe(true);
				if (Option.isSome(failure))
					expect(failure.value).toBe(resource.getCriticalFailureFn());
			}
			expect(events).toEqual([
				"discard",
				"host-released",
			]);
		},
	);

	it("discards the active Game permanently before host cleanup without saving or clearing saves", async () => {
		const save = vi.fn();
		const discard = vi.fn();
		const clear = vi.fn(() => Effect.void);
		const resource = makeResource({
			packageId: "retired",
			disposeFx: Effect.sync(save),
			disposeWithoutSaveFx: Effect.sync(discard),
		});
		const create = vi.fn(() => Effect.succeed(resource));
		const harness = createHarness(create, clear);
		const owner = harness.startLease("retired");
		const lease = await owner.promise;
		await harness.adopt(lease);

		await harness.retire();
		await expect(harness.current()).resolves.toBeNull();
		await expect(harness.adopt(lease)).rejects.toThrow("retired");
		await expect(harness.reset(resource)).rejects.toThrow("retired");
		await expect(harness.recoverFailedSave("retired")).rejects.toThrow("retired");
		const successor = harness.startLease("successor");
		await expect(successor.promise).rejects.toThrow("retired");
		await expect(harness.claimForClose()).resolves.toBeNull();
		await successor.close();
		await owner.close();
		await harness.runtime.dispose();
		runtimes.splice(runtimes.indexOf(harness.runtime), 1);

		expect(save).not.toHaveBeenCalled();
		expect(clear).not.toHaveBeenCalled();
		expect(discard).toHaveBeenCalledOnce();
		expect(create).toHaveBeenCalledOnce();
	});

	it("cancels pending acquisition despite a native close claim and never adopts its late result", async () => {
		const save = vi.fn();
		const discard = vi.fn();
		const creation = Effect.runSync(Deferred.make<InstalledGameEngineResource>());
		const resource = makeResource({
			packageId: "late",
			disposeFx: Effect.sync(save),
			disposeWithoutSaveFx: Effect.sync(discard),
		});
		const create = vi.fn(() => Effect.uninterruptible(Deferred.await(creation)));
		const harness = createHarness(create);
		const owner = harness.startLease("late");
		void owner.promise.catch(() => undefined);
		await vi.waitFor(() => expect(create).toHaveBeenCalledOnce());
		const close = harness.claimForClose();
		const retired = harness.retire();
		Effect.runSync(Deferred.succeed(creation, resource));

		await retired;
		await expect(close).resolves.toBeNull();
		await expect(harness.current()).resolves.toBeNull();
		await owner.close();
		expect(discard).toHaveBeenCalledOnce();
		expect(save).not.toHaveBeenCalled();
	});

	it("invalidates an already published provisional lease and discards its exact resource", async () => {
		const discard = vi.fn();
		const resource = makeResource({
			packageId: "provisional",
			disposeWithoutSaveFx: Effect.sync(discard),
		});
		const harness = createHarness(() => Effect.succeed(resource));
		const owner = harness.startLease("provisional");
		const lease = await owner.promise;

		await harness.retire();
		await expect(harness.adopt(lease)).rejects.toThrow("retired");
		await owner.close();
		expect(discard).toHaveBeenCalledOnce();
	});

	it("joins a failing final save and releases the frozen child Game before host cleanup", async () => {
		const saving = Effect.runSync(Deferred.make<void>());
		const finish = Effect.runSync(Deferred.make<void>());
		const discard = vi.fn();
		const resource = makeResource({
			packageId: "failing-save",
			disposeFx: Deferred.succeed(saving, undefined).pipe(
				Effect.andThen(Deferred.await(finish)),
				Effect.andThen(Effect.fail(new Error("save failed"))),
			),
			disposeWithoutSaveFx: Effect.sync(discard),
		});
		const harness = createHarness(() => Effect.succeed(resource));
		const owner = harness.startLease("failing-save");
		await harness.adopt(await owner.promise);
		const releasing = harness.release(resource).catch((cause: unknown) => cause);
		await Effect.runPromise(Deferred.await(saving));
		let finished = false;
		const retired = harness.retire().then(() => {
			finished = true;
		});
		await Promise.resolve();
		expect(finished).toBe(false);
		expect(discard).not.toHaveBeenCalled();
		Effect.runSync(Deferred.succeed(finish, undefined));

		await releasing;
		await retired;
		await expect(harness.current()).resolves.toBeNull();
		await owner.close();
		await harness.runtime.dispose();
		runtimes.splice(runtimes.indexOf(harness.runtime), 1);
		expect(discard).toHaveBeenCalledOnce();
	});
});
