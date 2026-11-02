import { Cause, Deferred, Effect, Exit, Fiber } from "effect";
import { describe, expect, it, vi } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { GameWorkerErrorSchema } from "~/game-worker/schema/GameWorkerErrorSchema";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import { createGameWorkerClientFixture } from "~test/game-presentation/support/createGameWorkerClientFixture";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";

const createResourceHarness = () => {
	const { client } = createGameWorkerClientFixture();
	const disposedFn = vi.fn();
	const listeners = new Set<() => void>();
	let fatal: GameWorkerErrorSchema.Type | null = null;
	const publishFatalFn = (next: GameWorkerErrorSchema.Type) => {
		fatal = next;
		for (const listenerFn of listeners) listenerFn();
	};
	const resource = Effect.runSync(
		createGameEngineResourceFx({
			...client,
			getFatalErrorFn: () => fatal,
			subscribeFatalErrorFn: (listenerFn) => {
				listeners.add(listenerFn);
				return () => {
					listeners.delete(listenerFn);
				};
			},
			config: prepareGameConfigFn(testGameDirectoryConfig),
			resources: [],
			getResourceUrlFn: () => "blob:test",
			disposeFx: Effect.sync(disposedFn),
			disposeWithoutSaveFx: Effect.sync(disposedFn),
			flushSaveFx: Effect.void,
		}),
	);
	return {
		resource,
		client,
		publishFatalFn,
		disposedFn,
	};
};

describe("createGameEngineResourceFx", () => {
	it("keeps the first critical resource failure as its permanent publication guard", () => {
		const { resource } = createResourceHarness();
		const firstCause = new Error("final save failed");
		const notifyFn = vi.fn();
		resource.subscribeCriticalFailureFn(notifyFn);
		const first = resource.markCriticalFailureFn("game-leave", firstCause);
		const second = resource.markCriticalFailureFn("game-reset", new Error("later failure"));
		expect(second).toBe(first);
		expect(first.cause).toBe(firstCause);
		expect(notifyFn).toHaveBeenCalledOnce();
		expect(() => resource.assertUsableFn()).toThrow(first);
	});

	it.each([
		[
			"save-failed",
			"game-save",
		],
		[
			"presentation-failed",
			"game-presentation",
		],
		[
			"invalid-runtime",
			"game-runtime",
		],
	] as const)("projects the finite %s failure into %s", (code, operation) => {
		const { resource, publishFatalFn } = createResourceHarness();
		const failure = {
			code,
			message: "Worker session frozen",
		};
		publishFatalFn(failure);
		expect(resource.getCriticalFailureFn()).toMatchObject({
			operation,
			cause: failure,
		});
		expect(() => resource.assertUsableFn()).toThrow(resource.getCriticalFailureFn()!);
	});

	it("requests fail-stop before publication and preserves a complete local Cause through a reentrant finite fatal", () => {
		const { resource, client, publishFatalFn } = createResourceHarness();
		const order: string[] = [];
		vi.mocked(client.failStopFn).mockImplementation(() => {
			order.push("fail-stop");
			publishFatalFn({
				code: "presentation-failed",
				message: "Finite Worker error",
			});
		});
		resource.subscribeCriticalFailureFn(() => {
			order.push("publication");
		});
		const cause = Cause.combine(
			Cause.interrupt(4),
			Cause.die(new Error("Native teardown failed")),
		);
		resource.game.reportCriticalFailureFn("game-presentation", cause);
		const first = resource.getCriticalFailureFn();
		expect(client.failStopFn).toHaveBeenCalledWith("presentation", cause);
		expect(order).toEqual([
			"fail-stop",
			"publication",
		]);
		expect(first?.operation).toBe("game-presentation");
		expect(first?.cause).toBe(cause);
		publishFatalFn({
			code: "internal-failure",
			message: "Later Worker failure",
		});
		expect(resource.getCriticalFailureFn()).toBe(first);
	});
});

it("joins renderer retirement before host disposal, including repeated closes, subscriber and cleanup defects", async () => {
	const { resource, disposedFn } = createResourceHarness();
	const started = Deferred.makeUnsafe<void>();
	const gate = Deferred.makeUnsafe<void>();
	const defect = new Error("Renderer teardown failed");
	const subscriberDefect = new Error("Retirement observer failed");
	resource.game.presentation.subscribeFn(() => {
		throw subscriberDefect;
	});
	const finalizerFn = vi.fn();
	Effect.runSync(
		resource.game.presentation.registerFx(
			Deferred.succeed(started, undefined).pipe(
				Effect.andThen(Deferred.await(gate)),
				Effect.andThen(Effect.die(defect)),
				Effect.ensuring(Effect.sync(finalizerFn)),
			),
		),
	);
	const retiring = Effect.runFork(resource.game.disposeFx);
	await Effect.runPromise(Deferred.await(started));
	expect(resource.game.presentation.isRetiredFn()).toBe(true);
	expect(resource.game.presentation.isRetirementCompleteFn()).toBe(false);
	expect(Effect.runSync(resource.game.presentation.registerFx(Effect.void))).toBeNull();
	expect(disposedFn).not.toHaveBeenCalled();
	const second = Effect.runFork(resource.game.presentation.retireFx);
	await Promise.resolve();
	expect(second.pollUnsafe()).toBeUndefined();
	Effect.runSync(Deferred.succeed(gate, undefined));
	const exit = await Effect.runPromise(Fiber.await(retiring));
	expect(Exit.isFailure(exit)).toBe(true);
	if (Exit.isFailure(exit))
		expect(exit.cause.reasons.filter(Cause.isDieReason).map((reason) => reason.defect)).toEqual(
			expect.arrayContaining([
				defect,
				subscriberDefect,
			]),
		);
	expect(disposedFn).toHaveBeenCalledOnce();
	expect(resource.game.presentation.isRetirementCompleteFn()).toBe(true);
	await Effect.runPromise(Fiber.await(second));
	expect(finalizerFn).toHaveBeenCalledOnce();
});
