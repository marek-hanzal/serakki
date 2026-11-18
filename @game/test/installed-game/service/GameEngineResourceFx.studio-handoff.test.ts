import { Deferred, Effect } from "effect";
import { describe, expect, it, vi } from "vitest";

import { CriticalGameLifecycleError } from "~/playable-game/error/CriticalGameLifecycleError";

import { createHarness, makeResource, runtimes } from "./GameEngineResourceFx.test/fixture";

describe("GameEngineResourceFx / Studio handoff", () => {
	it("returns an active Game to its save route and joins in-flight finalization", async () => {
		const finalizationStarted = Effect.runSync(Deferred.make<void>());
		const finalizationGate = Effect.runSync(Deferred.make<void>());
		const resource = makeResource({
			packageId: "package:active",
			disposeFx: Deferred.succeed(finalizationStarted, undefined).pipe(
				Effect.andThen(Deferred.await(finalizationGate)),
			),
		});
		const harness = createHarness(() => Effect.succeed(resource));
		const lease = harness.startLease("package:active");
		await harness.adopt(await lease.promise);

		expect(await harness.prepareStudioHandoff()).toBe(resource);
		const finalization = harness.release(resource);
		await Effect.runPromise(Deferred.await(finalizationStarted));
		const studioEntry = vi.fn();
		const handoff = harness.prepareStudioHandoff().then(studioEntry);

		expect(studioEntry).not.toHaveBeenCalled();
		Effect.runSync(Deferred.succeed(finalizationGate, undefined));
		await finalization;
		await handoff;

		expect(studioEntry).toHaveBeenCalledWith(null);
		await lease.close();
	});

	it("blocks Studio publication until provisional Game disposal completes", async () => {
		const disposalStarted = Effect.runSync(Deferred.make<void>());
		const disposalGate = Effect.runSync(Deferred.make<void>());
		const resource = makeResource({
			packageId: "package:provisional",
			disposeWithoutSaveFx: Deferred.succeed(disposalStarted, undefined).pipe(
				Effect.andThen(Deferred.await(disposalGate)),
			),
		});
		const harness = createHarness(() => Effect.succeed(resource));
		const lease = harness.startLease("package:provisional");
		await lease.promise;
		const publishStudioGame = vi.fn();

		const handoff = harness.prepareStudioHandoff().then(publishStudioGame);
		await Effect.runPromise(Deferred.await(disposalStarted));

		expect(publishStudioGame).not.toHaveBeenCalled();
		Effect.runSync(Deferred.succeed(disposalGate, undefined));
		await handoff;

		expect(publishStudioGame).toHaveBeenCalledOnce();
		expect(await harness.current()).toBeNull();
		await lease.close();
	});

	it("keeps failed provisional disposal visible and prevents Studio publication", async () => {
		const disposalFailure = new Error("provisional disposal failed");
		const resource = makeResource({
			packageId: "package:failed-disposal",
			disposeWithoutSaveFx: Effect.fail(disposalFailure),
		});
		const harness = createHarness(() => Effect.succeed(resource));
		const lease = harness.startLease("package:failed-disposal");
		await lease.promise;
		const publishStudioGame = vi.fn();

		const failure = await harness
			.prepareStudioHandoff()
			.then(publishStudioGame)
			.catch((cause: unknown) => cause);

		expect(failure).toBeInstanceOf(CriticalGameLifecycleError);
		expect(failure).toMatchObject({
			operation: "engine-ownership",
			cause: disposalFailure,
		});
		expect(publishStudioGame).not.toHaveBeenCalled();
		await expect(harness.current()).rejects.toBe(failure);
		await expect(harness.prepareStudioHandoff()).rejects.toBe(failure);
		await lease.close();
		await expect(harness.runtime.dispose()).rejects.toBe(disposalFailure);
		runtimes.splice(runtimes.indexOf(harness.runtime), 1);
	});
});
