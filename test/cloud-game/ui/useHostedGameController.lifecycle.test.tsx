// @vitest-environment jsdom
import { Cause, Deferred, Effect, Exit } from "effect";
import { act } from "react";
import { expect, it, vi } from "vitest";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { GameLoopFx } from "~/game-tick/service/GameLoopFx";
import {
	createHarness,
	makeResource,
} from "../../installed-game/service/GameEngineResourceFx.test/fixture";
import { mountGameRouteFn } from "./useHostedGameController.lifecycle.test/fixture";

const runtimeEdge = vi.hoisted(() => ({
	runPromiseExitFn: vi.fn(),
}));
vi.mock("~/application-runtime/service/RendererRuntime", () => ({
	RendererRuntime: {
		runPromiseExit: runtimeEdge.runPromiseExitFn,
	},
}));
vi.mock("../../../src/cloud-game/fx/resolveHostedGameEntryFx", () => ({
	resolveHostedGameEntryFx: ({ packageId }: { readonly packageId: string }) =>
		Effect.succeed({
			packageId,
			confirmNewGame: false,
		}),
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it.each([
	[
		"typed failure",
		Cause.fail(new Error("Restore rejected")),
	],
	[
		"mixed failure",
		Cause.combine(
			Cause.fail("Restore rejected"),
			Cause.combine(Cause.die(new Error("Restore defect")), Cause.interrupt(42)),
		),
	],
	[
		"interruption",
		Cause.interrupt(42),
	],
] as const)(
	"passes the complete %s Cause from the active cloud command to its caller",
	async (_name, cause: Cause.Cause<unknown>) => {
		const resource = makeResource({
			packageId: "A",
			prepareRestoreFx: () => Effect.failCause(cause),
		});
		const harness = createHarness(() => Effect.succeed(resource));
		runtimeEdge.runPromiseExitFn.mockImplementation(harness.runtime.runPromiseExit);
		const route = await mountGameRouteFn();
		try {
			await act(async () => {
				const pending = route.readControllerFn("A").navigation.loadFn("manual");
				const rejection = pending.catch((error: unknown) => error);
				const exit: Exit.Exit<unknown, unknown> =
					await runtimeEdge.runPromiseExitFn.mock.results[1].value;
				if (Exit.isSuccess(exit)) throw new Error("Restore unexpectedly succeeded.");
				expect(await rejection).toBe(exit.cause);
				expect(exit.cause.reasons.map((reason) => reason._tag)).toEqual(
					cause.reasons.map((reason) => reason._tag),
				);
			});
			expect(route.router.state.matches.at(-1)?.routeId).toBe("/my/game/$packageId/board");
			expect(await harness.current()).toBe(resource);
		} finally {
			await route.unmountFn();
		}
	},
);

it.each([
	"load",
	"reset",
] as const)(
	"retires %s continuation while accepted destruction settles before B acquisition",
	async (command) => {
		const gate = Effect.runSync(Deferred.make<void>());
		const discardStartedFn = vi.fn();
		const discardedFn = vi.fn();
		const appliedFn = vi.fn();
		const clearedFn = vi.fn();
		const created: string[] = [];
		const resourceA = makeResource({
			packageId: "A",
			disposeWithoutSaveFx: Effect.sync(discardStartedFn).pipe(
				Effect.andThen(Deferred.await(gate)),
				Effect.andThen(Effect.sync(discardedFn)),
			),
			prepareRestoreFx: () => Effect.succeed(Effect.sync(appliedFn)),
		});
		const resourceB = makeResource({
			packageId: "B",
		});
		const harness = createHarness(
			(packageId) =>
				Effect.sync(() => {
					created.push(packageId);
					return packageId === "A" ? resourceA : resourceB;
				}),
			() => Effect.sync(clearedFn),
		);
		runtimeEdge.runPromiseExitFn.mockImplementation(harness.runtime.runPromiseExit);
		const route = await mountGameRouteFn();
		try {
			let pending: Promise<unknown> | undefined;
			await act(async () => {
				const navigation = route.readControllerFn("A").navigation;
				pending =
					command === "load" ? navigation.loadFn("manual") : navigation.hardResetFn();
				await vi.waitFor(() => expect(discardStartedFn).toHaveBeenCalledOnce());
			});
			await route.navigateToBFn();
			await act(async () => {
				Effect.runSync(Deferred.succeed(gate, undefined));
				await pending;
			});
			await route.waitForPlayingFn("B");
			expect(created).toEqual([
				"A",
				"B",
			]);
			expect(discardedFn).toHaveBeenCalledOnce();
			expect(appliedFn).toHaveBeenCalledTimes(command === "load" ? 1 : 0);
			expect(clearedFn).toHaveBeenCalledTimes(command === "reset" ? 1 : 0);
			expect(await harness.current()).toBe(resourceB);
		} finally {
			Effect.runSync(Deferred.succeed(gate, undefined));
			await route.unmountFn();
		}
	},
);

it.each([
	"load",
	"reset",
] as const)("cancels %s reacquisition when the original package route retires", async (command) => {
	const gate = Effect.runSync(Deferred.make<void>());
	const interruptedFn = vi.fn();
	const created: string[] = [];
	const resourceA = makeResource({
		packageId: "A",
	});
	const resourceB = makeResource({
		packageId: "B",
	});
	const harness = createHarness((packageId) =>
		Effect.suspend(() => {
			created.push(packageId);
			if (packageId === "A" && created.length > 1) {
				return Deferred.await(gate).pipe(
					Effect.as(resourceA),
					Effect.onInterrupt(() => Effect.sync(interruptedFn)),
				);
			}
			return Effect.succeed(packageId === "A" ? resourceA : resourceB);
		}),
	);
	runtimeEdge.runPromiseExitFn.mockImplementation(harness.runtime.runPromiseExit);
	const route = await mountGameRouteFn();
	try {
		let pending: Promise<unknown> | undefined;
		await act(async () => {
			const navigation = route.readControllerFn("A").navigation;
			pending = command === "load" ? navigation.loadFn("manual") : navigation.hardResetFn();
			await vi.waitFor(() =>
				expect(created).toEqual([
					"A",
					"A",
				]),
			);
		});
		await route.navigateToBFn();
		await route.waitForPlayingFn("B");
		await pending;
		expect(interruptedFn).toHaveBeenCalledOnce();
		expect(created).toEqual([
			"A",
			"A",
			"B",
		]);
		expect(await harness.current()).toBe(resourceB);
	} finally {
		Effect.runSync(Deferred.succeed(gate, undefined));
		await route.unmountFn();
	}
});

it("settles retired A release without returning the new B route to My", async () => {
	const gate = Effect.runSync(Deferred.make<void>());
	const releaseStartedFn = vi.fn();
	const releasedFn = vi.fn();
	const returnToMyFn = vi.fn();
	const resourceA = makeResource({
		packageId: "A",
		disposeFx: Effect.sync(releaseStartedFn).pipe(
			Effect.andThen(Deferred.await(gate)),
			Effect.andThen(Effect.sync(releasedFn)),
		),
	});
	const resourceB = makeResource({
		packageId: "B",
	});
	const harness = createHarness((packageId) =>
		Effect.succeed(packageId === "A" ? resourceA : resourceB),
	);
	runtimeEdge.runPromiseExitFn.mockImplementation(harness.runtime.runPromiseExit);
	const route = await mountGameRouteFn(returnToMyFn);
	try {
		let pending: Promise<unknown> | undefined;
		await act(async () => {
			pending = route.readControllerFn("A").navigation.mainMenuFn();
			await vi.waitFor(() => expect(releaseStartedFn).toHaveBeenCalledOnce());
		});
		await route.navigateToBFn();
		await act(async () => {
			Effect.runSync(Deferred.succeed(gate, undefined));
			await pending;
		});
		await route.waitForPlayingFn("B");
		expect(releasedFn).toHaveBeenCalledOnce();
		expect(returnToMyFn).not.toHaveBeenCalled();
		expect(await harness.current()).toBe(resourceB);
	} finally {
		Effect.runSync(Deferred.succeed(gate, undefined));
		await route.unmountFn();
	}
});

it.each([
	"settingsFn",
	"cheatsFn",
] as const)("retires %s navigation while A is waiting for pause", async (command) => {
	const gate = Effect.runSync(Deferred.make<void>());
	const pauseStartedFn = vi.fn();
	const resourceA = makeResource({
		packageId: "A",
	});
	const resourceB = makeResource({
		packageId: "B",
	});
	const harness = createHarness((packageId) =>
		Effect.succeed(packageId === "A" ? resourceA : resourceB),
	);
	runtimeEdge.runPromiseExitFn.mockImplementation(
		(
			operationFx: Effect.Effect<unknown, unknown, GameEngineResourceFx | GameLoopFx>,
			options?: Effect.RunOptions,
		) =>
			harness.runtime.runPromiseExit(
				Effect.provideService(operationFx, GameLoopFx, {
					pause: Effect.sync(pauseStartedFn).pipe(Effect.andThen(Deferred.await(gate))),
					resume: Effect.void,
					stop: Effect.void,
				}),
				options,
			),
	);
	const route = await mountGameRouteFn();
	try {
		let pending: Promise<unknown> | undefined;
		await act(async () => {
			const navigateFn = route.readControllerFn("A").navigation[command];
			if (navigateFn === undefined) throw new Error("Missing panel navigation.");
			pending = navigateFn();
			await vi.waitFor(() => expect(pauseStartedFn).toHaveBeenCalledOnce());
		});
		await route.navigateToBFn();
		await act(async () => {
			Effect.runSync(Deferred.succeed(gate, undefined));
			await pending;
		});
		await route.waitForPlayingFn("B");
		expect(route.router.state.matches.at(-1)?.routeId).toBe("/my/game/$packageId/board");
		expect(
			route.router.state.matches.find((match) => match.routeId === "/my/game/$packageId")
				?.params.packageId,
		).toBe("B");
		expect(await harness.current()).toBe(resourceB);
	} finally {
		Effect.runSync(Deferred.succeed(gate, undefined));
		await route.unmountFn();
	}
});
