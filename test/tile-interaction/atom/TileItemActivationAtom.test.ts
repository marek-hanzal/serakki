import { scheduleTask } from "@effect/atom-react";
import { Cause, Deferred, Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterAll, beforeAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Game } from "~/installed-game/type/Game";
import { GameSessionNotRunningError } from "~/game-session/error/GameSessionNotRunningError";
import { TileItemActivationAtom } from "~/tile-interaction/atom/TileItemActivationAtom";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";

beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());

const engineCommands = vi.hoisted(() => ({
	activate: vi.fn(),
}));
const failStop = vi.fn<Game["failStopFn"]>();

vi.mock("~/item-interaction/fx/activateRuntimeItemFx", () => ({
	activateRuntimeItemFx: (props: unknown) => engineCommands.activate(props),
}));

const command = {
	kind: "enqueue",
	ownerItemId: "runtime:producer",
	ownerRevision: "revision:producer",
	onOpenFx: Effect.void,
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
	getSnapshotFn: () => ({
		items: [],
		currentSpace: "home",
	}),
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: Only failStopFn and runFx are consumed by this Atom test; constructing a live Game would add session lifecycle unrelated to command coalescing.
} as unknown as Game;

beforeEach(() => {
	engineCommands.activate.mockReset();
	failStop.mockReset();
});

afterEach(() => {
	for (const registry of registries.splice(0)) registry.dispose();
});

describe("TileItemActivationAtom", () => {
	it("coalesces a rage-click burst while another owner remains independent", async () => {
		const staleFailure = "open" as const;
		const firstGate = Effect.runSync(Deferred.make<"open">());
		engineCommands.activate
			.mockReturnValueOnce(Deferred.await(firstGate))
			.mockReturnValueOnce(Effect.succeed("accepted"))
			.mockReturnValue(Effect.succeed("accepted"));
		const registry = createRegistry();
		const atom = TileItemActivationAtom(game);
		const unmount = registry.mount(atom);

		registry.set(atom, command);
		await vi.waitFor(() => expect(engineCommands.activate).toHaveBeenCalledOnce());
		expect([
			...registry.get(atom),
		]).toEqual([
			command.ownerItemId,
		]);
		for (let click = 0; click < 3; click += 1) registry.set(atom, command);
		await Promise.resolve();
		expect(engineCommands.activate).toHaveBeenCalledOnce();
		registry.set(atom, {
			...command,
			ownerItemId: "runtime:other-producer",
		});
		await vi.waitFor(() => expect(engineCommands.activate).toHaveBeenCalledTimes(2));
		await vi.waitFor(() =>
			expect([
				...registry.get(atom),
			]).toEqual([
				command.ownerItemId,
			]),
		);
		Effect.runSync(Deferred.succeed(firstGate, staleFailure));
		await vi.waitFor(() => expect(registry.get(atom).size > 0).toBe(false));
		registry.set(atom, command);
		await vi.waitFor(() => expect(engineCommands.activate).toHaveBeenCalledTimes(3));
		unmount();
	});

	it("holds admission through Game settlement and isolates a replacement Game with the same owner", async () => {
		const gate = Effect.runSync(Deferred.make<void>());
		const failure = "open" as const;
		engineCommands.activate
			.mockReturnValueOnce(Effect.succeed(failure))
			.mockReturnValue(Effect.succeed("accepted"));
		const retiringGame: Game = {
			...game,
			runFx: (effect) => game.runFx(effect).pipe(Effect.ensuring(Deferred.await(gate))),
		};
		const registry = createRegistry();
		const oldAtom = TileItemActivationAtom(retiringGame);
		const newAtom = TileItemActivationAtom(game);
		registry.mount(oldAtom);
		registry.mount(newAtom);
		registry.set(oldAtom, command);
		await vi.waitFor(() => expect(engineCommands.activate).toHaveBeenCalledOnce());
		registry.set(oldAtom, {
			...command,
			kind: "fill",
		});
		expect(engineCommands.activate).toHaveBeenCalledTimes(1);
		registry.set(newAtom, command);
		await vi.waitFor(() => expect(engineCommands.activate).toHaveBeenCalledTimes(2));
		await vi.waitFor(() => expect(registry.get(newAtom).size > 0).toBe(false));
		expect(registry.get(oldAtom).size > 0).toBe(true);
		Effect.runSync(Deferred.succeed(gate, undefined));
		await vi.waitFor(() => expect(registry.get(oldAtom).size > 0).toBe(false));
		registry.set(newAtom, command);
		registry.set(oldAtom, command);
		await vi.waitFor(() => expect(engineCommands.activate).toHaveBeenCalledTimes(4));
		expect(failStop).not.toHaveBeenCalled();
	});

	it("treats Provider teardown interruption as cancellation without fail-stopping the Game", async () => {
		const entered = Effect.runSync(Deferred.make<void>());
		const interrupted = Effect.runSync(Deferred.make<void>());
		engineCommands.activate.mockReturnValue(
			Deferred.succeed(entered, undefined).pipe(
				Effect.andThen(Effect.never),
				Effect.onInterrupt(() =>
					Deferred.succeed(interrupted, undefined).pipe(Effect.asVoid),
				),
			),
		);
		const registry = createRegistry();
		const atom = TileItemActivationAtom(game);
		const unmount = registry.mount(atom);
		registry.set(atom, command);
		await Effect.runPromise(Deferred.await(entered));

		unmount();
		await Effect.runPromise(Deferred.await(interrupted));

		expect(failStop).not.toHaveBeenCalled();
	});

	it.each([
		"command",
		"Game",
	] as const)("preserves the exact defect or mixed Cause from %s", async (boundary) => {
		const cause = Cause.combine(
			Cause.fail(
				new GameSessionNotRunningError({
					message: "Session retired",
					state: "disposed",
				}),
			),
			Cause.die(new Error("Mixed defect")),
		);
		failStop.mockClear();
		engineCommands.activate.mockReturnValue(Effect.failCause(cause));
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
		const atom = TileItemActivationAtom(failedGame);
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
	});
});

it("opens only the latest unchanged live owner after command settlement", async () => {
	let revision: string = command.ownerRevision;
	const opened = vi.fn();
	const gate = Effect.runSync(Deferred.make<"open">());
	engineCommands.activate
		.mockReturnValueOnce(Deferred.await(gate))
		.mockReturnValue(Effect.succeed("open"));
	const liveGame: Game = {
		...game,
		getSnapshotFn: () => {
			const snapshot = {
				currentSpace: "home",
				items: [
					{
						id: command.ownerItemId,
						revision,
						location: {
							scope: "board",
							space: "home",
						},
					},
				],
			};
			// biome-ignore lint/nursery/noUnsafeTypeAssertion: This settlement-only fake supplies currentSpace and exact owner identity/location; engine state validation is covered by the real activation tests.
			return snapshot as unknown as import("~/game-runtime/schema/RuntimeSchema").RuntimeSchema.Type;
		},
	};
	const registry = createRegistry();
	const atom = TileItemActivationAtom(liveGame);
	registry.mount(atom);
	registry.set(atom, {
		...command,
		onOpenFx: Effect.sync(opened),
	});
	await vi.waitFor(() => expect(engineCommands.activate).toHaveBeenCalledOnce());
	revision = "revision:replacement";
	Effect.runSync(Deferred.succeed(gate, "open"));
	await vi.waitFor(() => expect(registry.get(atom).size).toBe(0));
	expect(opened).not.toHaveBeenCalled();
	registry.set(atom, {
		...command,
		ownerRevision: revision,
		onOpenFx: Effect.sync(opened),
	});
	await vi.waitFor(() => expect(opened).toHaveBeenCalledOnce());

	const late = Effect.runSync(Deferred.make<"open">());
	engineCommands.activate
		.mockReturnValueOnce(Deferred.await(late))
		.mockReturnValueOnce(Effect.succeed("accepted"));
	await vi.waitFor(() => expect(registry.get(atom).size).toBe(0));
	registry.set(atom, {
		...command,
		ownerRevision: revision,
		onOpenFx: Effect.sync(opened),
	});
	await vi.waitFor(() => expect(engineCommands.activate).toHaveBeenCalledTimes(3));
	registry.set(atom, {
		...command,
		ownerItemId: "other",
		onOpenFx: Effect.sync(opened),
	});
	await vi.waitFor(() => expect(engineCommands.activate).toHaveBeenCalledTimes(4));
	Effect.runSync(Deferred.succeed(late, "open"));
	await vi.waitFor(() => expect(registry.get(atom).size).toBe(0));
	expect(opened).toHaveBeenCalledOnce();
});
