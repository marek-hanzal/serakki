import { scheduleTask } from "@effect/atom-react";
import { Cause, Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterEach, describe, expect, it, vi } from "vitest";

import { updateGameCheatsAtom } from "~/game-cheat/atom/updateGameCheatsAtom";
import { CheatAvailabilityAtom } from "~/application-settings/atom/CheatAvailabilityAtom";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { PlayableGame } from "~/playable-game/type/PlayableGame";
import { createGameEngineFixture } from "~test/game-presentation/support/createGameEngineFixture";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";

const registries: AtomRegistry.AtomRegistry[] = [];
const games: PlayableGame[] = [];
const createProbeFn = async () => {
	const config = prepareGameConfigFn(createJobTestConfig());
	const { game, requestFn } = createGameEngineFixture(config);
	requestFn.mockResolvedValue({
		enabled: true,
		everEnabled: true,
		speedUpGameplay: false,
	});
	games.push(game);
	const failStopFn = vi.spyOn(game, "failStopFn");
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	registries.push(registry);
	const atom = updateGameCheatsAtom(game);
	const unmountFn = registry.mount(atom);
	return {
		game,
		registry,
		atom,
		failStopFn,
		unmountFn,
	};
};

afterEach(async () => {
	for (const registry of registries.splice(0)) registry.dispose();
	for (const game of games.splice(0)) await Effect.runPromise(game.disposeWithoutSaveFx);
});

describe("exact-Game Cheat command result", () => {
	it("keeps an accepted flag request alive when the screen and registry retire", async () => {
		const { registry, atom, game, unmountFn } = await createProbeFn();
		const pending = Promise.withResolvers<{
			enabled: boolean;
			everEnabled: boolean;
			speedUpGameplay: boolean;
		}>();
		const requestFn = vi.spyOn(game, "requestFn").mockReturnValueOnce(pending.promise);
		try {
			registry.set(CheatAvailabilityAtom, true);
			registry.set(atom, {
				action: "cheat-mode",
				enabled: true,
			});
			await vi.waitFor(() => expect(requestFn).toHaveBeenCalledOnce());
			const signal = requestFn.mock.calls[0]?.[1];
			if (signal === undefined)
				throw new Error("Expected the real Effect adapter's AbortSignal.");
			unmountFn();
			registry.dispose();
			await Promise.resolve();
			expect(signal.aborted).toBe(false);
			pending.resolve({
				enabled: true,
				everEnabled: true,
				speedUpGameplay: false,
			});
			await pending.promise;
			expect(signal.aborted).toBe(false);
		} finally {
			pending.resolve({
				enabled: true,
				everEnabled: true,
				speedUpGameplay: false,
			});
		}
	});

	it("refuses new revoked mutations without marking the save and still admits Studio control commands", async () => {
		const { registry, atom, game } = await createProbeFn();
		const admittedFn = vi.spyOn(game, "requestFn");
		registry.set(CheatAvailabilityAtom, false);
		registry.set(atom, {
			action: "cheat-mode",
			enabled: true,
		});
		registry.set(atom, {
			action: "speed-up-gameplay",
			enabled: true,
		});
		expect(admittedFn).not.toHaveBeenCalled();
		expect(game.getStatusFn().cheats.everEnabled).toBe(false);
		expect(registry.get(atom)).toEqual({
			kind: "idle",
		});
		registry.set(CheatAvailabilityAtom, true);
		registry.set(atom, {
			action: "cheat-mode",
			enabled: true,
		});
		await vi.waitFor(() =>
			expect(registry.get(atom)).toEqual({
				kind: "saved",
				action: "cheat-mode",
			}),
		);
		expect(admittedFn).toHaveBeenCalledOnce();
		expect(admittedFn.mock.calls[0]?.[0]).toEqual({
			op: "cheat.setEnabled",
			payload: {
				enabled: true,
			},
		});
		registry.set(CheatAvailabilityAtom, false);
		const controlFn = vi.fn();
		registry.set(atom, {
			action: "control",
			runFx: Effect.sync(controlFn),
		});
		await vi.waitFor(() => expect(controlFn).toHaveBeenCalledOnce());
	});

	it("retries an identical command after an isolated typed rejection without fail-stop", async () => {
		const { registry, atom, failStopFn } = await createProbeFn();
		const error = new Error("Control rejected");
		let outcomeFx: Effect.Effect<void, unknown> = Effect.fail(error);
		const calledFn = vi.fn();
		const command = {
			action: "control",
			runFx: Effect.suspend(() => {
				calledFn();
				return outcomeFx;
			}),
		} as const;
		registry.set(atom, command);
		await vi.waitFor(() =>
			expect(registry.get(atom)).toEqual({
				kind: "error",
				action: "control",
				error,
			}),
		);
		outcomeFx = Effect.void;
		registry.set(atom, command);
		await vi.waitFor(() =>
			expect(registry.get(atom)).toEqual({
				kind: "idle",
			}),
		);
		expect(calledFn).toHaveBeenCalledTimes(2);
		expect(failStopFn).not.toHaveBeenCalled();
	});

	it.each([
		Cause.combine(Cause.fail(new Error("Rejected")), Cause.die(new Error("Defect"))),
		Cause.combine(Cause.fail(new Error("Rejected")), Cause.interrupt()),
	])("fail-stops the exact Game with the original Cause and refuses retry: %s", async (cause) => {
		const { registry, atom, failStopFn } = await createProbeFn();
		try {
			registry.set(atom, {
				action: "control",
				runFx: Effect.failCause(cause),
			});
		} catch (error) {
			expect(error).toBe(cause);
		}
		await vi.waitFor(() =>
			expect(failStopFn).toHaveBeenCalledExactlyOnceWith("presentation", cause),
		);
		let thrown: unknown;
		try {
			registry.get(atom);
		} catch (error) {
			thrown = error;
		}
		expect(thrown).toBe(cause);
		const retryFn = vi.fn();
		registry.set(atom, {
			action: "control",
			runFx: Effect.sync(retryFn),
		});
		expect(retryFn).not.toHaveBeenCalled();
	});

	it("keeps pure interruption terminal pending without fail-stop or sibling admission", async () => {
		const { registry, atom, failStopFn } = await createProbeFn();
		let completeFn: () => void = () => undefined;
		const completed = new Promise<void>((resolveFn) => {
			completeFn = resolveFn;
		});
		registry.set(atom, {
			action: "control",
			runFx: Effect.interrupt.pipe(Effect.ensuring(Effect.sync(() => completeFn()))),
		});
		await completed;
		expect(registry.get(atom)).toEqual({
			kind: "pending",
			action: "control",
		});
		const retryFn = vi.fn();
		registry.set(atom, {
			action: "control",
			runFx: Effect.sync(retryFn),
		});
		expect(retryFn).not.toHaveBeenCalled();
		expect(failStopFn).not.toHaveBeenCalled();
	});

	it("interrupts a departing screen and retires a fresh command with its registry", async () => {
		const { registry, atom, failStopFn, unmountFn } = await createProbeFn();
		const interruptedFn = vi.fn();
		const command = {
			action: "control",
			runFx: Effect.never.pipe(Effect.onInterrupt(() => Effect.sync(interruptedFn))),
		} as const;
		registry.set(atom, command);
		expect(registry.get(atom)).toEqual({
			kind: "pending",
			action: "control",
		});
		unmountFn();
		await vi.waitFor(() => expect(interruptedFn).toHaveBeenCalledOnce());
		registry.mount(atom);
		expect(registry.get(atom)).toEqual({
			kind: "idle",
		});
		registry.set(atom, command);
		expect(registry.get(atom)).toEqual({
			kind: "pending",
			action: "control",
		});
		registry.dispose();
		await vi.waitFor(() => expect(interruptedFn).toHaveBeenCalledTimes(2));
		expect(registry.getNodes().size).toBe(0);
		expect(failStopFn).not.toHaveBeenCalled();
	});
});
