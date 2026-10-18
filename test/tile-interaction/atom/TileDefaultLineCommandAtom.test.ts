import { scheduleTask } from "@effect/atom-react";
import { Cause, Deferred, Effect } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterAll, beforeAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Game } from "~/installed-game/type/Game";
import { GameSessionNotRunningError } from "~/game-session/error/GameSessionNotRunningError";
import { TileDefaultLineCommandAtom } from "~/tile-interaction/atom/TileDefaultLineCommandAtom";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";

beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());

const engineCommands = vi.hoisted(() => ({
	enqueue: vi.fn(),
	fill: vi.fn(),
}));
const failStop = vi.fn<Game["failStopFn"]>();

vi.mock("~/production-job/fx/enqueueDefaultLineFx", () => ({
	enqueueDefaultLineFx: (props: unknown) => engineCommands.enqueue(props),
}));
vi.mock("~/production-job/fx/fillDefaultLineQueueFx", () => ({
	fillDefaultLineQueueFx: (props: unknown) => engineCommands.fill(props),
}));

const command = {
	kind: "enqueue",
	ownerItemId: "runtime:producer",
} as const;

const registries: AtomRegistry.AtomRegistry[] = [];

const createRegistry = () => {
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	registries.push(registry);
	return registry;
};

const game = {
	failStopFn: failStop,
	runFx: (effect: Effect.Effect<unknown, unknown>) => effect,
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: Only failStopFn and runFx are consumed by this Atom test; constructing a live Game would add session lifecycle unrelated to command coalescing.
} as unknown as Game;

const runCommand = async () => {
	const registry = createRegistry();
	const atom = TileDefaultLineCommandAtom(game);
	const unmount = registry.mount(atom);
	registry.set(atom, command);
	await vi.waitFor(() => expect(engineCommands.enqueue).toHaveBeenCalledOnce());
	return {
		atom,
		registry,
		unmount,
	};
};

beforeEach(() => {
	engineCommands.enqueue.mockReset();
	engineCommands.fill.mockReset();
	failStop.mockReset();
});

afterEach(() => {
	for (const registry of registries.splice(0)) registry.dispose();
});

describe("TileDefaultLineCommandAtom", () => {
	it("coalesces a rage-click burst while another owner remains independent", async () => {
		const staleFailure = {
			_tag: "StaleMissingInputs",
		} as const;
		const firstGate = Effect.runSync(Deferred.make<never, typeof staleFailure>());
		engineCommands.enqueue
			.mockReturnValueOnce(Deferred.await(firstGate))
			.mockReturnValueOnce(
				Effect.succeed({
					id: "request:other",
				}),
			)
			.mockReturnValue(Effect.void);
		const registry = createRegistry();
		const atom = TileDefaultLineCommandAtom(game);
		const unmount = registry.mount(atom);

		registry.set(atom, command);
		await vi.waitFor(() => expect(engineCommands.enqueue).toHaveBeenCalledOnce());
		for (let click = 0; click < 100; click += 1) registry.set(atom, command);
		await Promise.resolve();
		expect(engineCommands.enqueue).toHaveBeenCalledOnce();
		registry.set(atom, {
			...command,
			ownerItemId: "runtime:other-producer",
		});
		await vi.waitFor(() => expect(engineCommands.enqueue).toHaveBeenCalledTimes(2));
		Effect.runSync(Deferred.fail(firstGate, staleFailure));
		await vi.waitFor(() => expect(AsyncResult.isWaiting(registry.get(atom))).toBe(false));
		registry.set(atom, command);
		await vi.waitFor(() => expect(engineCommands.enqueue).toHaveBeenCalledTimes(3));
		unmount();
	});

	it("admits the same intent again after its previous engine command settles", async () => {
		engineCommands.enqueue.mockReturnValue(
			Effect.succeed({
				id: "request:accepted",
			}),
		);
		const registry = createRegistry();
		const atom = TileDefaultLineCommandAtom(game);
		const unmount = registry.mount(atom);

		registry.set(atom, command);
		await vi.waitFor(() => expect(engineCommands.enqueue).toHaveBeenCalledOnce());
		await vi.waitFor(() => expect(AsyncResult.isWaiting(registry.get(atom))).toBe(false));
		await Promise.resolve();
		registry.set(atom, command);

		await vi.waitFor(() => expect(engineCommands.enqueue).toHaveBeenCalledTimes(2));
		expect(engineCommands.enqueue).toHaveBeenCalledWith({
			ownerItemId: command.ownerItemId,
		});
		unmount();
	});

	it("holds admission through Game settlement and isolates a replacement Game with the same owner", async () => {
		const gate = Effect.runSync(Deferred.make<void>());
		const failure = {
			_tag: "MissingInputs",
		} as const;
		engineCommands.enqueue
			.mockReturnValueOnce(Effect.fail(failure))
			.mockReturnValue(Effect.void);
		const retiringGame: Game = {
			...game,
			runFx: (effect) => game.runFx(effect).pipe(Effect.ensuring(Deferred.await(gate))),
		};
		const registry = createRegistry();
		const oldAtom = TileDefaultLineCommandAtom(retiringGame);
		const newAtom = TileDefaultLineCommandAtom(game);
		registry.mount(oldAtom);
		registry.mount(newAtom);
		registry.set(oldAtom, command);
		await vi.waitFor(() => expect(engineCommands.enqueue).toHaveBeenCalledOnce());
		registry.set(oldAtom, {
			...command,
			kind: "fill",
		});
		expect(engineCommands.fill).not.toHaveBeenCalled();
		registry.set(newAtom, command);
		await vi.waitFor(() => expect(engineCommands.enqueue).toHaveBeenCalledTimes(2));
		await vi.waitFor(() => expect(AsyncResult.isWaiting(registry.get(newAtom))).toBe(false));
		expect(AsyncResult.isWaiting(registry.get(oldAtom))).toBe(true);
		Effect.runSync(Deferred.succeed(gate, undefined));
		await vi.waitFor(() => expect(AsyncResult.isWaiting(registry.get(oldAtom))).toBe(false));
		registry.set(newAtom, command);
		registry.set(oldAtom, command);
		await vi.waitFor(() => expect(engineCommands.enqueue).toHaveBeenCalledTimes(4));
		expect(failStop).not.toHaveBeenCalled();
	});

	it("treats Provider teardown interruption as cancellation without fail-stopping the Game", async () => {
		const entered = Effect.runSync(Deferred.make<void>());
		const interrupted = Effect.runSync(Deferred.make<void>());
		engineCommands.enqueue.mockReturnValue(
			Deferred.succeed(entered, undefined).pipe(
				Effect.andThen(Effect.never),
				Effect.onInterrupt(() =>
					Deferred.succeed(interrupted, undefined).pipe(Effect.asVoid),
				),
			),
		);
		const registry = createRegistry();
		const atom = TileDefaultLineCommandAtom(game);
		const unmount = registry.mount(atom);
		registry.set(atom, command);
		await Effect.runPromise(Deferred.await(entered));

		unmount();
		await Effect.runPromise(Deferred.await(interrupted));

		expect(failStop).not.toHaveBeenCalled();
	});

	it("routes one fill command and excludes another action for the same unsettled owner", async () => {
		const gate = Effect.runSync(Deferred.make<void>());
		engineCommands.fill.mockReturnValue(
			Deferred.await(gate).pipe(
				Effect.as({
					added: [],
					capacity: 5,
					lineUid: "line:producer",
					used: 5,
				}),
			),
		);
		const registry = createRegistry();
		const atom = TileDefaultLineCommandAtom(game);
		const unmount = registry.mount(atom);

		registry.set(atom, {
			kind: "fill",
			ownerItemId: command.ownerItemId,
		});
		await vi.waitFor(() => expect(engineCommands.fill).toHaveBeenCalledOnce());
		registry.set(atom, command);
		await Promise.resolve();

		expect(engineCommands.fill).toHaveBeenCalledWith({
			ownerItemId: command.ownerItemId,
		});
		expect(engineCommands.enqueue).not.toHaveBeenCalled();
		Effect.runSync(Deferred.succeed(gate, undefined));
		await vi.waitFor(() => expect(AsyncResult.isWaiting(registry.get(atom))).toBe(false));
		unmount();
	});

	it("admits retry after rejection without a React error reset", async () => {
		const failure = {
			_tag: "JobQueueFullError",
		} as const;
		engineCommands.enqueue.mockReturnValue(Effect.fail(failure));

		const { atom, registry, unmount } = await runCommand();

		await vi.waitFor(() => {
			expect(registry.get(atom)).toMatchObject({
				_tag: "Success",
				waiting: false,
			});
		});
		expect(failStop).not.toHaveBeenCalled();
		engineCommands.enqueue.mockReturnValue(
			Effect.succeed({
				id: "request:retry",
			}),
		);
		registry.set(atom, command);
		await vi.waitFor(() => expect(engineCommands.enqueue).toHaveBeenCalledTimes(2));
		unmount();
	});

	it.each([
		"command",
		"Game",
	] as const)("preserves the exact defect or mixed Cause from %s", async (boundary) => {
		for (const cause of [
			Cause.die(new Error("Enqueue defect")),
			Cause.combine(
				Cause.fail(
					new GameSessionNotRunningError({
						message: "Session retired",
						state: "disposed",
					}),
				),
				Cause.die(new Error("Mixed defect")),
			),
		]) {
			failStop.mockClear();
			engineCommands.enqueue.mockReturnValue(Effect.failCause(cause));
			const failedGame: Game =
				boundary === "command"
					? {
							...game,
						}
					: {
							...game,
							runFx: () => Effect.failCause(cause),
						};
			const registry = createRegistry();
			const atom = TileDefaultLineCommandAtom(failedGame);
			await expect(
				(async () => {
					registry.mount(atom);
					registry.set(atom, command);
					await vi.waitFor(() => expect(failStop).toHaveBeenCalledOnce());
					registry.get(atom);
				})(),
			).rejects.toBe(cause);
			expect(failStop).toHaveBeenCalledOnce();
			expect(failStop).toHaveBeenCalledWith("ui", cause);
		}
	});
});
