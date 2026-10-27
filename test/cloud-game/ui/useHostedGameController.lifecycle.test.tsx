// @vitest-environment jsdom
import { Cause, Deferred, Effect, Exit, type Scope } from "effect";
import type { GameEntry } from "~/game-onboarding/type/GameEntry";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { act } from "react";
import { expect, it, vi } from "vitest";
import {
	createHarness,
	makeResource,
} from "../../installed-game/service/GameEngineResourceFx.test/fixture";
import { mountGameRouteFn } from "./useHostedGameController.lifecycle.test/fixture";

const runtimeEdge = vi.hoisted(() => ({
	runPromiseExitFn: vi.fn(),
	prepareEntryFn: vi.fn<() => Effect.Effect<GameEntry | null, unknown, Scope.Scope>>(),
}));
vi.mock("~/application-runtime/service/RendererRuntime", () => ({
	RendererRuntime: {
		runSync: Effect.runSync,
		runPromise: async (effect: Effect.Effect<unknown, unknown>) => {
			const exit: Exit.Exit<unknown, unknown> = await runtimeEdge.runPromiseExitFn(effect);
			if (Exit.isFailure(exit)) throw exit.cause;
			return exit.value;
		},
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
vi.mock("~/game-onboarding/fx/prepareGameEntryFx", () => ({
	prepareGameEntryFx: () => runtimeEdge.prepareEntryFn() ?? Effect.succeed(null),
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it.each([
	"return",
	"back",
	"replacement",
] as const)("discards the exact failed bootstrap on %s before fresh B entry", async (departure) => {
	const failure = new Error("A package read failed");
	const navigationFailure = new Error("Hub navigation failed");
	const returnToMyFn = vi
		.fn()
		.mockRejectedValueOnce(navigationFailure)
		.mockResolvedValue(undefined);
	const created: string[] = [];
	const resourceB = makeResource({
		packageId: "B",
	});
	const harness = createHarness((packageId) => {
		created.push(packageId);
		return packageId === "A" ? Effect.fail(failure) : Effect.succeed(resourceB);
	});
	runtimeEdge.runPromiseExitFn.mockImplementation(harness.runtime.runPromiseExit);
	const route = await mountGameRouteFn(returnToMyFn, false);
	try {
		await route.enterFn("A");
		await vi.waitFor(async () => {
			await act(async () => undefined);
			expect(route.readControllerFn("A").state).toEqual({
				kind: "failed",
				error: failure,
			});
		});
		if (departure === "return") {
			await expect(route.readControllerFn("A").returnFromFailureFn()).rejects.toBe(
				navigationFailure,
			);
			await route.readControllerFn("A").returnFromFailureFn();
			expect(returnToMyFn).toHaveBeenCalledTimes(2);
		} else if (departure === "back") {
			await act(async () => route.router.history.back());
			await vi.waitFor(() => expect(route.router.state.location.pathname).toBe("/my/hub"));
			expect(returnToMyFn).not.toHaveBeenCalled();
		}
		await route.navigateToBFn();
		await route.waitForPlayingFn("B");
		expect(created).toEqual([
			"A",
			"B",
		]);
		expect(await harness.current()).toBe(resourceB);
	} finally {
		await route.unmountFn();
	}
});

it.each([
	[
		"mixed failure",
		Cause.combine(
			Cause.fail("Restore rejected"),
			Cause.combine(Cause.die(new Error("Restore defect")), Cause.interrupt(42)),
		),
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
					await runtimeEdge.runPromiseExitFn.mock.results.at(-1)?.value;
				if (Exit.isSuccess(exit)) throw new Error("Restore unexpectedly succeeded.");
				expect(await rejection).toBe(exit.cause);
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

it("cancels Load reacquisition when the original package route retires", async () => {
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
			pending = navigation.loadFn("manual");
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
	"hub",
	"package",
] as const)("readmits a live A when pending departure to %s is superseded", async (destination) => {
	const gate = Deferred.makeUnsafe<void>();
	const started = Deferred.makeUnsafe<void>();
	const created: string[] = [];
	const harness = createHarness((packageId) =>
		Effect.gen(function* () {
			created.push(packageId);
			if (packageId === "B") {
				yield* Deferred.succeed(started, undefined);
				yield* Deferred.await(gate);
			}
			return makeResource({
				packageId,
			});
		}),
	);
	runtimeEdge.runPromiseExitFn.mockImplementation(harness.runtime.runPromiseExit);
	const route = await mountGameRouteFn();
	try {
		const initial = await harness.current();
		if (initial === null) throw new Error("Expected live A.");
		if (destination === "hub") {
			route.router.routesById["/my/hub"].options.loader = async () => {
				Effect.runSync(Deferred.succeed(started, undefined));
				await Effect.runPromise(Deferred.await(gate));
			};
			await act(async () => route.router.history.back());
		} else await route.navigateToBFn();
		await Effect.runPromise(Deferred.await(started));
		await act(async () => {
			if (destination === "hub") route.router.history.forward();
			else route.router.history.back();
		});
		await vi.waitFor(async () => {
			await act(async () => undefined);
			const state = route.readControllerFn("A").state;
			expect(state.kind).toBe("playing");
			if (state.kind !== "playing") return;
			expect(await harness.current()).toBe(state.resource);
			expect(state.resource).not.toBe(initial);
			expect(state.resource.game.presentation.isRetiredFn()).toBe(false);
		});
		expect(created.filter((id) => id === "A")).toHaveLength(2);
	} finally {
		Effect.runSync(Deferred.succeed(gate, undefined));
		await route.unmountFn();
	}
});

it("retains welcome media during pending departure, rejects stale Return and admits Enter from its readmitted lease", async () => {
	const started = Deferred.makeUnsafe<void>();
	const hubGate = Deferred.makeUnsafe<void>();
	const acquisition = Deferred.makeUnsafe<void>();
	const mediaReleasedFn = vi.fn();
	let acquisitions = 0;
	const returnFn = vi.fn();
	runtimeEdge.prepareEntryFn.mockImplementation(() =>
		Effect.gen(function* () {
			let mediaLive = true;
			yield* Effect.addFinalizer(() =>
				Effect.sync(() => {
					mediaLive = false;
					mediaReleasedFn();
				}),
			);
			return {
				config: prepareGameConfigFn(testGameDirectoryConfig),
				tutorialSeen: true,
				resolveResourceFn: () => {
					if (!mediaLive) throw new Error("Read of released welcome media");
					return undefined;
				},
			};
		}),
	);
	const harness = createHarness((packageId) =>
		Effect.gen(function* () {
			acquisitions += 1;
			if (acquisitions === 1) yield* Deferred.await(acquisition);
			return makeResource({
				packageId,
			});
		}),
	);
	runtimeEdge.runPromiseExitFn.mockImplementation(harness.runtime.runPromiseExit);
	const route = await mountGameRouteFn(returnFn, false);
	try {
		const first = route.readControllerFn("A").state;
		if (first.kind !== "welcome") throw new Error("Expected prepared welcome.");
		let entering: Promise<void> | undefined;
		await act(async () => {
			entering = route.readControllerFn("A").enterFn();
		});
		route.router.routesById["/my/hub"].options.loader = async () => {
			Effect.runSync(Deferred.succeed(started, undefined));
			await Effect.runPromise(Deferred.await(hubGate));
		};
		await act(async () => route.router.history.back());
		await Effect.runPromise(Deferred.await(started));
		expect(mediaReleasedFn).not.toHaveBeenCalled();
		expect(() =>
			first.entryLease.value.resolveResourceFn({
				resourceType: "image",
				resourceUid: "letter",
			}),
		).not.toThrow();
		await route.readControllerFn("A").returnToMyFn();
		expect(returnFn).not.toHaveBeenCalled();
		await act(async () => route.router.history.forward());
		await vi.waitFor(async () => {
			await act(async () => undefined);
			const state = route.readControllerFn("A").state;
			expect(state.kind).toBe("welcome");
			if (state.kind === "welcome") expect(state.entryLease).not.toBe(first.entryLease);
		});
		await entering;
		await act(async () => route.readControllerFn("A").enterFn());
		expect(route.readControllerFn("A").state.kind).toBe("playing");
		expect(acquisitions).toBe(2);
	} finally {
		Effect.runSync(Deferred.succeed(acquisition, undefined));
		Effect.runSync(Deferred.succeed(hubGate, undefined));
		await route.unmountFn();
		runtimeEdge.prepareEntryFn.mockReset();
	}
});
