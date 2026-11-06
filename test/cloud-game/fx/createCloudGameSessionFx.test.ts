import { Cause, Deferred, Effect, Exit, Scope } from "effect";
import { expect, it, vi } from "vitest";
import { createCloudGameSessionFx } from "~/cloud-game/fx/createCloudGameSessionFx";
import { GameSaveBootstrapError } from "~/installed-game/error/GameSaveBootstrapError";
import {
	createHarness,
	makeResource,
} from "../../installed-game/service/GameEngineResourceFx.test/fixture";

it("saves the exact departing Game before the same package can reopen and cancels only the successor waiter", async () => {
	const gate = Effect.runSync(Deferred.make<void>());
	const saveStartedFn = vi.fn();
	const savedFn = vi.fn();
	const original = makeResource({
		packageId: "same.package",
		disposeFx: Effect.sync(saveStartedFn).pipe(
			Effect.andThen(Deferred.await(gate)),
			Effect.andThen(Effect.sync(savedFn)),
		),
	});
	const reopened = makeResource({
		packageId: "same.package",
	});
	let creations = 0;
	const harness = createHarness(() =>
		Effect.sync(() => (creations++ === 0 ? original : reopened)),
	);
	const departingScope = Effect.runSync(Scope.make());
	const returningScope = Effect.runSync(Scope.make());
	const departing = await harness.runtime.runPromise(
		Effect.provideService(createCloudGameSessionFx(), Scope.Scope, departingScope),
	);
	const returning = await harness.runtime.runPromise(
		Effect.provideService(createCloudGameSessionFx(), Scope.Scope, returningScope),
	);
	try {
		expect(await harness.runtime.runPromise(departing.acquireFx("same.package"))).toBe(
			original,
		);
		const closing = harness.runtime.runPromise(Scope.close(departingScope, Exit.void));
		await vi.waitFor(() => expect(saveStartedFn).toHaveBeenCalledOnce());
		const controller = new AbortController();
		const waiter = harness.runtime.runPromiseExit(returning.acquireFx("same.package"), {
			signal: controller.signal,
		});
		controller.abort();
		expect(Exit.isFailure(await waiter)).toBe(true);
		expect(savedFn).not.toHaveBeenCalled();
		expect(creations).toBe(1);
		Effect.runSync(Deferred.succeed(gate, undefined));
		await closing;
		expect(savedFn).toHaveBeenCalledOnce();
		expect(await harness.current()).toBeNull();
		expect(await harness.runtime.runPromise(returning.acquireFx("same.package"))).toBe(
			reopened,
		);
		expect(await harness.current()).toBe(reopened);
		expect(creations).toBe(2);
	} finally {
		Effect.runSync(Deferred.succeed(gate, undefined));
		await Effect.runPromise(Scope.close(departingScope, Exit.void));
		await Effect.runPromise(Scope.close(returningScope, Exit.void));
	}
});

it("retains the complete acquisition Cause and never recovers a mixed save failure", async () => {
	const failure = new GameSaveBootstrapError({
		cause: new Error("Invalid save"),
		saveKey: {
			packageId: "failed.package",
		},
	});
	const defect = new Error("Bootstrap defect");
	const cause = Cause.combine(
		Cause.fail(failure),
		Cause.combine(Cause.die(defect), Cause.interrupt(42)),
	);
	const clearSaveFn = vi.fn();
	const createResourceFn = vi.fn(() => Effect.failCause(cause));
	const harness = createHarness(createResourceFn, () => Effect.sync(clearSaveFn));
	const scope = Effect.runSync(Scope.make());
	try {
		const session = await harness.runtime.runPromise(
			Effect.provideService(createCloudGameSessionFx(), Scope.Scope, scope),
		);
		for (const newGame of [
			false,
			true,
		]) {
			const exit = await harness.runtime.runPromiseExit(
				session.acquireFx("failed.package", newGame),
			);
			expect(Exit.isFailure(exit)).toBe(true);
			if (Exit.isFailure(exit)) {
				expect(exit.cause.reasons.map((reason) => reason._tag)).toEqual([
					"Fail",
					"Die",
					"Interrupt",
				]);
				expect(exit.cause.reasons.filter(Cause.isFailReason)[0]?.error).toBe(failure);
				expect(exit.cause.reasons.filter(Cause.isDieReason)[0]?.defect).toBe(defect);
				expect(exit.cause.reasons.filter(Cause.isInterruptReason)[0]?.fiberId).toBe(42);
			}
		}
		expect(createResourceFn).toHaveBeenCalledOnce();
		expect(clearSaveFn).not.toHaveBeenCalled();
	} finally {
		await Effect.runPromise(Scope.close(scope, Exit.void));
	}
});

it("preserves a Manual save written after hosted New Game recovers a corrupt Current", async () => {
	const packageId = "recovery.package";
	const invalidSave = new GameSaveBootstrapError({
		cause: new Error("Invalid Current"),
		saveKey: {
			packageId,
		},
	});
	const saveSlots = new Map([
		[
			"current",
			"invalid-save",
		],
	]);
	const peerManual = "peer-manual";
	const fresh = makeResource({
		packageId,
	});
	const clearSaveFn = vi.fn();
	let recoveredOnce = false;
	const harness = createHarness(
		() =>
			Effect.suspend(() => {
				if (saveSlots.has("current")) return Effect.fail(invalidSave);
				if (recoveredOnce)
					return Effect.succeed(
						makeResource({
							packageId,
						}),
					);
				recoveredOnce = true;
				// Another hosted document can write a Manual save during the fresh bootstrap.
				saveSlots.set("manual", peerManual);
				return Effect.succeed(fresh);
			}),
		(key) =>
			Effect.sync(() => {
				clearSaveFn(key);
				saveSlots.clear();
			}),
	);

	const resource = await harness.runtime.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const session = yield* createCloudGameSessionFx();
				return yield* session.acquireFx(packageId, true);
			}),
		),
	);
	expect(saveSlots.get("manual")).toBe(peerManual);
	expect(clearSaveFn).toHaveBeenCalledExactlyOnceWith({
		packageId,
	});
	expect(resource).toBe(fresh);
});
