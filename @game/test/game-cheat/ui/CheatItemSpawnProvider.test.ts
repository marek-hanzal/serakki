// long-file: 351 lines; CheatItemSpawnProvider lifecycle scenarios sharing one mocked worker command gate, registry and root cleanup, and Probe render harness.
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
// @vitest-environment jsdom

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Deferred, Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act, createElement, use } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CheatItemSpawnContext } from "~/game-cheat/context/CheatItemSpawnContext";
import { CheatItemSpawnProvider } from "~/game-cheat/ui/CheatItemSpawnProvider";
import type { PlayableGame } from "~/playable-game/type/PlayableGame";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { createGameEngineFixture } from "~test/game-presentation/support/createGameEngineFixture";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const commandState = vi.hoisted(() => ({
	byItemUid: new Map<number, Effect.Effect<unknown, unknown>>(),
}));
vi.mock("~/game-worker/fx/requestGameWorkerFx", () => ({
	requestGameWorkerFx: ({
		request,
	}: {
		readonly request: {
			readonly op: string;
			readonly payload: {
				readonly itemUid: number;
			};
		};
	}) => {
		if (request.op !== "cheat.spawnItem") throw new Error("Unexpected operation");
		const { itemUid } = request.payload;
		const commandFx = commandState.byItemUid.get(itemUid);
		if (commandFx === undefined) throw new Error(`Missing spawn command for ${itemUid}.`);
		return commandFx;
	},
}));

const roots: Array<ReturnType<typeof createRoot>> = [];
const registries: AtomRegistry.AtomRegistry[] = [];
const sessions: PlayableGame[] = [];
const releases: Deferred.Deferred<void>[] = [];

afterEach(async () => {
	for (const release of releases.splice(0)) Effect.runSync(Deferred.succeed(release, undefined));
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	for (const registry of registries.splice(0)) registry.dispose();
	for (const session of sessions.splice(0)) {
		await Effect.runPromise(session.disposeWithoutSaveFx);
	}
	commandState.byItemUid.clear();
	document.body.replaceChildren();
});

const makeRegistry = () => {
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	registries.push(registry);
	return registry;
};

const createTestGame = async () =>
	createGameEngineFixture(prepareGameConfigFn(createJobTestConfig())).game;

const makePendingCommand = () => {
	const entered = Effect.runSync(Deferred.make<void>());
	const release = Effect.runSync(Deferred.make<void>());
	const settled = Effect.runSync(Deferred.make<void>());
	const interruptedFn = vi.fn();
	releases.push(release);
	const commandFx = Deferred.succeed(entered, undefined).pipe(
		Effect.andThen(Deferred.await(release)),
		Effect.tap(() => Deferred.succeed(settled, undefined)),
		Effect.onInterrupt(() => Effect.sync(interruptedFn)),
	);
	return {
		commandFx,
		entered,
		release,
		settled,
		interruptedFn,
	};
};

const Probe = ({
	observe,
}: {
	readonly observe: (control: CheatItemSpawnContext.Control) => void;
}) => {
	const control = use(CheatItemSpawnContext);
	if (control === null) throw new Error("CheatItemSpawnProvider is not mounted.");
	observe(control);
	return null;
};

const renderProvider = ({
	game,
	observe,
	registry,
	root,
}: {
	readonly game: PlayableGame;
	readonly observe: (control: CheatItemSpawnContext.Control) => void;
	readonly registry: AtomRegistry.AtomRegistry;
	readonly root: ReturnType<typeof createRoot>;
}) =>
	root.render(
		createElement(
			RegistryContext.Provider,
			{
				value: registry,
			},
			createElement(
				CheatItemSpawnProvider,
				{
					game,
				},
				createElement(Probe, {
					observe,
				}),
			),
		),
	);

describe("CheatItemSpawnProvider lifecycle", () => {
	it("settles an accepted spawn after the Provider and its registry unmount", async () => {
		const session = await createTestGame();
		sessions.push(session);
		const pending = makePendingCommand();
		commandState.byItemUid.set(601, pending.commandFx);
		const game = session;
		const registry = makeRegistry();
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		let control: CheatItemSpawnContext.Control | undefined;

		await act(async () => {
			renderProvider({
				game,
				observe: (next) => {
					control = next;
				},
				registry,
				root,
			});
		});
		await act(async () => {
			control?.requestFn(601);
			await Effect.runPromise(Deferred.await(pending.entered));
		});

		await act(async () => root.unmount());
		roots.splice(roots.indexOf(root), 1);
		registry.dispose();
		expect(pending.interruptedFn).not.toHaveBeenCalled();
		Effect.runSync(Deferred.succeed(pending.release, undefined));
		await Effect.runPromise(Deferred.await(pending.settled));
		expect(pending.interruptedFn).not.toHaveBeenCalled();
	});

	it("retires the Game A waiter and exposes a fresh result when the Provider moves to Game B", async () => {
		const firstSession = await createTestGame();
		const secondSession = await createTestGame();
		sessions.push(firstSession, secondSession);
		const first = makePendingCommand();
		commandState.byItemUid.set(602, first.commandFx);
		const gameA = firstSession;
		commandState.byItemUid.set(603, Effect.succeed("game-b"));
		const gameB = secondSession;
		const registry = makeRegistry();
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		let control: CheatItemSpawnContext.Control | undefined;
		const observe = (next: CheatItemSpawnContext.Control) => {
			control = next;
		};

		await act(async () => {
			renderProvider({
				game: gameA,
				observe,
				registry,
				root,
			});
		});
		const retired = control;
		if (retired === undefined) throw new Error("Missing Game A control.");
		await act(async () => {
			retired.requestFn(602);
			await Effect.runPromise(Deferred.await(first.entered));
		});

		await act(async () => {
			renderProvider({
				game: gameB,
				observe,
				registry,
				root,
			});
		});
		expect(first.interruptedFn).not.toHaveBeenCalled();
		if (control === undefined) throw new Error("Expected Game B spawn control.");
		expect(control.state.kind).toBe("idle");
		const current = control;
		await act(async () => {
			current.requestFn(603);
			await vi.waitFor(() => expect(current.readStateFn().kind).toBe("success"));
		});
		await vi.waitFor(() => {
			if (control === undefined) throw new Error("Expected Game B spawn control.");
			expect(control.state.kind).toBe("success");
		});
		await act(async () => {
			Effect.runSync(Deferred.succeed(first.release, undefined));
			await Effect.runPromise(Deferred.await(first.settled));
		});
		expect(first.interruptedFn).not.toHaveBeenCalled();
		expect(control.state.kind).toBe("success");
		const lateFn = vi.fn();
		commandState.byItemUid.set(604, Effect.sync(lateFn));
		await act(async () => retired.requestFn(604));
		expect(lateFn).not.toHaveBeenCalled();
		commandState.byItemUid.set(602, Effect.void);
		await act(async () =>
			renderProvider({
				game: gameA,
				observe,
				registry,
				root,
			}),
		);
		await act(async () => control?.requestFn(602));
		await vi.waitFor(() => expect(control?.state.kind).toBe("success"));
		await act(async () => retired.resetFn());
		expect(control.state.kind).toBe("success");
	});

	it("admits a second spawn while the first command reply is pending", async () => {
		const session = await createTestGame();
		sessions.push(session);
		const bothEntered = Effect.runSync(Deferred.make<void>());
		const releaseBoth = Effect.runSync(Deferred.make<void>());
		let invocation = 0;
		const commandFx = Effect.gen(function* () {
			invocation += 1;
			if (invocation === 2) yield* Deferred.succeed(bothEntered, undefined);
			yield* Deferred.await(releaseBoth);
		});
		commandState.byItemUid.set(605, commandFx);
		commandState.byItemUid.set(606, commandFx);
		const game = session;
		const registry = makeRegistry();
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		let control: CheatItemSpawnContext.Control | undefined;

		await act(async () => {
			renderProvider({
				game,
				observe: (next) => {
					control = next;
				},
				registry,
				root,
			});
		});
		if (control === undefined) throw new Error("Expected spawn control.");
		await act(async () => {
			control?.requestFn(605);
			control?.requestFn(606);
			await Effect.runPromise(Deferred.await(bothEntered));
		});
		expect(invocation).toBe(2);

		await act(async () => {
			await Effect.runPromise(Deferred.succeed(releaseBoth, undefined));
		});
		await vi.waitFor(() => {
			if (control === undefined) throw new Error("Expected spawn control.");
			expect(control.state.kind).toBe("success");
		});
	});
});

it("keeps an accepted spawn and its settlement across a same-session metadata wrapper", async () => {
	const session = await createTestGame();
	sessions.push(session);
	const entered = Effect.runSync(Deferred.make<void>());
	const release = Effect.runSync(Deferred.make<void>());
	const interruptedFn = vi.fn();
	commandState.byItemUid.set(
		607,
		Deferred.succeed(entered, undefined).pipe(
			Effect.andThen(Deferred.await(release)),
			Effect.onInterrupt(() => Effect.sync(interruptedFn)),
		),
	);
	const game = session;
	const registry = makeRegistry();
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);
	let control: CheatItemSpawnContext.Control | undefined;
	const observe = (next: CheatItemSpawnContext.Control) => {
		control = next;
	};
	await act(async () =>
		renderProvider({
			game,
			observe,
			registry,
			root,
		}),
	);
	await act(async () => {
		control?.requestFn(607);
		await Effect.runPromise(Deferred.await(entered));
	});
	await act(async () =>
		renderProvider({
			game: {
				...game,
				config: {
					...game.config,
				},
			},
			observe,
			registry,
			root,
		}),
	);
	expect(control?.state.kind).toBe("pending");
	await act(async () => {
		Effect.runSync(Deferred.succeed(release, undefined));
	});
	await vi.waitFor(() => expect(control?.state.kind).toBe("success"));
	expect(interruptedFn).not.toHaveBeenCalled();
});
