// @vitest-environment jsdom

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterContextProvider,
} from "@tanstack/react-router";
import { Deferred, Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act, createElement, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { CheatAvailabilityAtom } from "~/application-settings/atom/CheatAvailabilityAtom";
import { updateGameCheatsAtom } from "~/game-cheat/atom/updateGameCheatsAtom";
import { useCheatsController } from "~/game-cheat/ui/useCheatsController";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { PlayableGame } from "~/playable-game/type/PlayableGame";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { createTestGameSession } from "~test/support/createTestGameSession";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const cleanups: Array<() => void | Promise<void>> = [];

afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0).reverse()) await cleanupFn();
	document.body.replaceChildren();
});

const createGameFn = async () => {
	const config = prepareGameConfigFn(createJobTestConfig());
	const session = await createTestGameSession({
		config,
		tickIntervalMs: 60_000,
	});
	const game = {
		...session,
		config,
		resources: [],
		getResourceUrlFn: () => "blob:test",
	} satisfies PlayableGame;
	cleanups.push(() => Effect.runPromise(game.disposeWithoutSaveFx));
	return game;
};

const renderControllerFn = async (game: PlayableGame) => {
	const router = createRouter({
		routeTree: createRootRoute({
			beforeLoad: () => Promise.resolve(),
		}),
		history: createMemoryHistory({
			initialEntries: [
				"/",
			],
		}),
	});
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	registry.set(CheatAvailabilityAtom, true);
	cleanups.push(() => registry.dispose());
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	cleanups.push(() => act(async () => root.unmount()));
	const navigateFn = vi.fn<(replace: boolean) => void>();
	let outcomeFx: Effect.Effect<void, unknown> = Effect.void;
	let controller: useCheatsController.Output | undefined;
	let beforeEffectsFn = () => {};
	const returnToBoardFx = (replace: boolean) =>
		Effect.sync(() => navigateFn(replace)).pipe(
			Effect.andThen(Effect.suspend(() => outcomeFx)),
		);
	const Probe = ({ current }: { readonly current: PlayableGame }) => {
		controller = useCheatsController({
			game: current,
			returnToBoardFx,
		});
		useLayoutEffect(() => beforeEffectsFn());
		return null;
	};
	const renderFn = async (current: PlayableGame | undefined) => {
		await act(async () => {
			root.render(
				createElement(RouterContextProvider, {
					router,
					children: createElement(
						RegistryContext.Provider,
						{
							value: registry,
						},
						current === undefined
							? null
							: createElement(Probe, {
									current,
								}),
					),
				}),
			);
		});
	};
	const readControllerFn = () => {
		if (controller === undefined) throw new Error("Expected mounted Cheats controller.");
		return controller;
	};
	await renderFn(game);
	return {
		router,
		registry,
		navigateFn,
		renderFn,
		readControllerFn,
		setBeforeEffectsFn: (callbackFn: () => void) => {
			beforeEffectsFn = callbackFn;
		},
		setOutcomeFn: (effect: Effect.Effect<void, unknown>) => {
			outcomeFx = effect;
		},
	};
};

it("retires retained Cheat callbacks on departure even while the exact Game Atom remains mounted", async () => {
	const game = await createGameFn();
	const writingFn = vi.spyOn(game, "runFx");
	const probe = await renderControllerFn(game);
	const unmountAtomFn = probe.registry.mount(updateGameCheatsAtom(game));
	cleanups.push(unmountAtomFn);
	const oldBackFn = probe.readControllerFn().onBackFn;
	const oldModel = probe.readControllerFn().model;
	await probe.renderFn(undefined);
	await act(async () => {
		oldBackFn();
		oldModel.setEnabledFn(true);
		oldModel.setSpeedUpGameplayFn(true);
	});
	expect(probe.navigateFn).not.toHaveBeenCalled();
	expect(writingFn).not.toHaveBeenCalled();
	expect(probe.registry.get(updateGameCheatsAtom(game))).toEqual({
		kind: "idle",
	});

	await probe.renderFn(game);
	await act(async () => {
		oldBackFn();
		oldModel.setEnabledFn(true);
		oldModel.setSpeedUpGameplayFn(true);
	});
	expect(probe.navigateFn).not.toHaveBeenCalled();
	expect(writingFn).not.toHaveBeenCalled();
	await act(async () => probe.readControllerFn().onBackFn());
	expect(probe.navigateFn).toHaveBeenCalledExactlyOnceWith(false);
});

it("rechecks a deferred revocation when the Router becomes idle without retiring its visit", async () => {
	const game = await createGameFn();
	const probe = await renderControllerFn(game);
	const gate = Promise.withResolvers<void>();
	const waitingFn = vi.fn(() => gate.promise);
	probe.router.routeTree.options.beforeLoad = waitingFn;
	let loading: Promise<void> | undefined;
	try {
		probe.setBeforeEffectsFn(() => {
			probe.setBeforeEffectsFn(() => {});
			loading = probe.router.load();
		});
		await act(async () => probe.registry.set(CheatAvailabilityAtom, false));
		await vi.waitFor(() => expect(waitingFn).toHaveBeenCalledOnce());
		expect(probe.router.state.status).toBe("pending");
		expect(probe.navigateFn).not.toHaveBeenCalled();
	} finally {
		gate.resolve();
		await act(async () => {
			await loading;
		});
	}
	await vi.waitFor(() => expect(probe.navigateFn).toHaveBeenCalledExactlyOnceWith(true));
});

it("does not revive old Cheat callbacks when Game A is replaced by B and later returns", async () => {
	const gameA = await createGameFn();
	const gameB = await createGameFn();
	const writingAFn = vi.spyOn(gameA, "runFx"),
		writingBFn = vi.spyOn(gameB, "runFx");
	const probe = await renderControllerFn(gameA);
	cleanups.push(probe.registry.mount(updateGameCheatsAtom(gameA)));
	cleanups.push(probe.registry.mount(updateGameCheatsAtom(gameB)));
	const backAFn = probe.readControllerFn().onBackFn;
	const modelA = probe.readControllerFn().model;
	await probe.renderFn(gameB);
	const backBFn = probe.readControllerFn().onBackFn;
	const modelB = probe.readControllerFn().model;
	await act(async () => {
		backAFn();
		modelA.setEnabledFn(true);
		modelA.setSpeedUpGameplayFn(true);
	});
	expect(probe.navigateFn).not.toHaveBeenCalled();
	expect(writingAFn).not.toHaveBeenCalled();
	await probe.renderFn(gameA);
	await act(async () => {
		backAFn();
		backBFn();
		modelA.setEnabledFn(true);
		modelA.setSpeedUpGameplayFn(true);
		modelB.setEnabledFn(true);
		modelB.setSpeedUpGameplayFn(true);
	});
	expect(probe.navigateFn).not.toHaveBeenCalled();
	expect(writingAFn).not.toHaveBeenCalled();
	expect(writingBFn).not.toHaveBeenCalled();
	await act(async () => probe.readControllerFn().onBackFn());
	expect(probe.navigateFn).toHaveBeenCalledExactlyOnceWith(false);
});

it("admits a new A revocation after visiting a blocked B without retrying the rejected old visit", async () => {
	const gameA = await createGameFn();
	const gameB = await createGameFn();
	const probe = await renderControllerFn(gameA);
	const rejection = new Error("Navigation rejected");
	probe.setOutcomeFn(Effect.fail(rejection));
	await act(async () => probe.registry.set(CheatAvailabilityAtom, false));
	expect(probe.navigateFn).toHaveBeenCalledExactlyOnceWith(true);
	await probe.renderFn(gameA);
	expect(probe.navigateFn).toHaveBeenCalledTimes(1);
	const unmountAtomFn = probe.registry.mount(updateGameCheatsAtom(gameB));
	cleanups.push(unmountAtomFn);
	await act(async () =>
		probe.registry.set(updateGameCheatsAtom(gameB), {
			action: "exit",
			runFx: Effect.never,
		}),
	);
	await probe.renderFn(gameB);
	expect(probe.navigateFn).toHaveBeenCalledTimes(1);
	await probe.renderFn(gameA);
	expect(probe.navigateFn).toHaveBeenCalledTimes(2);
	expect(probe.registry.get(updateGameCheatsAtom(gameA))).toEqual({
		kind: "error",
		action: "exit",
		error: rejection,
	});
});

it("settles a mutation accepted before revocation without admitting same-tick Back", async () => {
	const base = await createGameFn();
	const release = Deferred.makeUnsafe<void>();
	const game: PlayableGame = {
		...base,
		runFx: (effect) => base.runFx(effect).pipe(Effect.tap(() => Deferred.await(release))),
	};
	const probe = await renderControllerFn(game);
	try {
		probe.setBeforeEffectsFn(() => {
			probe.setBeforeEffectsFn(() => {});
			probe.readControllerFn().model.setEnabledFn(true);
			probe.readControllerFn().onBackFn();
		});
		await probe.renderFn(game);
		expect(base.getSnapshotFn().cheats.enabled).toBe(true);
		await act(async () => probe.registry.set(CheatAvailabilityAtom, false));
		expect(probe.navigateFn).not.toHaveBeenCalled();
		expect(probe.registry.get(updateGameCheatsAtom(game))).toEqual({
			kind: "pending",
			action: "cheat-mode",
		});
	} finally {
		await act(async () => {
			Effect.runSync(Deferred.succeed(release, undefined));
		});
	}
	await vi.waitFor(() => expect(probe.navigateFn).toHaveBeenCalledExactlyOnceWith(true));
});
