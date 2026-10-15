import { Deferred, Effect, Exit, Scope } from "effect";
import { expect, it, vi } from "vitest";
import { createCloudGameSessionFx } from "~/cloud-game/fx/createCloudGameSessionFx";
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
