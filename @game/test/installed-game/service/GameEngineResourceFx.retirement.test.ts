import { Cause, Deferred, Effect, Exit, Option, Scope } from "effect";
import { CriticalGameLifecycleError } from "~/playable-game/error/CriticalGameLifecycleError";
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
			await Effect.runPromise(
				service.openFx({
					packageId: "failed-retirement",
				}),
			);
			const first = Effect.runPromiseExit(service.retireFx);
			await Effect.runPromise(Deferred.await(started));
			const concurrent = Effect.runPromiseExit(service.retireFx);
			await expect(Effect.runPromise(service.releaseFx(resource))).rejects.toThrow("retired");
			Effect.runSync(Deferred.succeed(finish, undefined));
			const exits = await Promise.all([
				first,
				concurrent,
			]);
			const current = Effect.runSync(service.currentFx);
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
			expect(current).toMatchObject({
				_tag: "Broken",
				error: resource.getCriticalFailureFn(),
				frozen: null,
			});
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
		await harness.open("retired");

		await harness.retire();
		expect(harness.current()._tag).toBe("Closed");
		await expect(harness.reset(resource)).rejects.toThrow("retired");
		await expect(harness.open("successor")).rejects.toThrow("retired");
		await expect(harness.close()).resolves.toEqual({
			type: "none",
		});
		await harness.runtime.dispose();
		runtimes.splice(runtimes.indexOf(harness.runtime), 1);

		expect(save).not.toHaveBeenCalled();
		expect(clear).not.toHaveBeenCalled();
		expect(discard).toHaveBeenCalledOnce();
		expect(create).toHaveBeenCalledOnce();
	});

	it("discards a late open result and never publishes it as usable", async () => {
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
		const opening = harness.open("late");
		await vi.waitFor(() => expect(create).toHaveBeenCalledOnce());
		const retired = harness.retire();
		Effect.runSync(Deferred.succeed(creation, resource));

		await retired;
		await expect(opening).rejects.toThrow("retired");
		expect(harness.current()._tag).toBe("Closed");
		expect(discard).toHaveBeenCalledOnce();
		expect(save).not.toHaveBeenCalled();
	});

	it("joins an admitted close and settles readers only after retirement", async () => {
		const creation = Effect.runSync(Deferred.make<void>());
		const resource = makeResource({
			packageId: "close-retire",
		});
		const harness = createHarness(() => Deferred.await(creation).pipe(Effect.as(resource)));
		const opening = harness.open("close-retire").catch((cause: unknown) => cause);
		const firstClose = harness.close();
		const retired = harness.retire();
		const secondClose = harness.close();
		let settled = false;
		const settling = harness.runtime.runPromise(harness.service.settledFx).then((state) => {
			settled = true;
			return state;
		});
		await Promise.resolve();
		expect(settled).toBe(false);

		Effect.runSync(Deferred.succeed(creation, undefined));
		expect(await opening).toBeInstanceOf(Error);
		const result = await firstClose;
		expect(await secondClose).toBe(result);
		await retired;
		expect((await settling)._tag).toBe("Closed");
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
		await harness.open("failing-save");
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

		expect(await releasing).toBeInstanceOf(CriticalGameLifecycleError);
		await retired;
		expect(harness.current()._tag).toBe("Closed");
		await harness.runtime.dispose();
		runtimes.splice(runtimes.indexOf(harness.runtime), 1);
		expect(discard).toHaveBeenCalledOnce();
	});
});
