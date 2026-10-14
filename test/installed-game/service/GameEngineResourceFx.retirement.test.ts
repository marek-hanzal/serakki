import { Deferred, Effect } from "effect";
import { describe, expect, it, vi } from "vitest";

import type { InstalledGameEngineResource } from "~/installed-game/type/Game";
import { createHarness, makeResource, runtimes } from "./GameEngineResourceFx.test/fixture";

describe("GameEngineResourceFx / application session retirement", () => {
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
