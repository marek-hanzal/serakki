import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
// @vitest-environment jsdom

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Deferred, Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act, createElement, use } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Game } from "~/installed-game/type/Game";
import type { GameSession } from "~/game-session/type/GameSession";
import { CheatItemSpawnContext } from "~/game-cheat/context/CheatItemSpawnContext";
import { CheatItemSpawnProvider } from "~/game-cheat/ui/CheatItemSpawnProvider";
import { createTestGameSession } from "~test/support/createTestGameSession";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const commandState = vi.hoisted(() => ({
	byItemUid: new Map<string, Effect.Effect<unknown, unknown>>(),
}));
vi.mock("~/game-cheat/fx/spawnCheatItemFx", () => ({
	spawnCheatItemFx: ({ itemUid }: { readonly itemUid: string }) => {
		const commandFx = commandState.byItemUid.get(itemUid);
		if (commandFx === undefined) throw new Error(`Missing spawn command for ${itemUid}.`);
		return commandFx;
	},
}));

const roots: Array<ReturnType<typeof createRoot>> = [];
const registries: AtomRegistry.AtomRegistry[] = [];
const sessions: GameSession[] = [];

afterEach(async () => {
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

const makeGame = (session: GameSession, suffix: string): Game => ({
	diagnosticSessionId: crypto.randomUUID(),
	...session,
	manualSaveFx: Effect.void,
	listSavesFx: Effect.succeed([]),
	prepareRestoreFx: () => Effect.succeed(Effect.void),
	directory: {
		packageId: `package:spawn-${suffix}`,
		contentHash: `content:spawn-${suffix}`,
		title: `Spawn ${suffix}`,
		runtime: "mini" as const,
		version: "1.0",
		serakki: "1.0",
		projectRevision: 1,
		source: "user",
	},
	config: prepareGameConfigFn(createJobTestConfig()),
	saveKey: {
		packageId: `package:spawn-${suffix}`,
	},
	resources: [],
	getResourceUrlFn: () => "blob:test",
});

const makePendingCommand = () => {
	const entered = Effect.runSync(Deferred.make<void>());
	const interrupted = Effect.runSync(Deferred.make<void>());
	const commandFx = Deferred.succeed(entered, undefined).pipe(
		Effect.andThen(Effect.never),
		Effect.onInterrupt(() => Deferred.succeed(interrupted, undefined).pipe(Effect.asVoid)),
	);
	return {
		commandFx,
		entered,
		interrupted,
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
	readonly game: Game;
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
	it("interrupts the actual session command when the Provider unmounts", async () => {
		const session = await createTestGameSession({
			config: prepareGameConfigFn(createJobTestConfig()),
			tickIntervalMs: 60_000,
		});
		sessions.push(session);
		const pending = makePendingCommand();
		commandState.byItemUid.set("item:test", pending.commandFx);
		const game = makeGame(session, "a");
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
		control?.requestFn("item:test");
		await Effect.runPromise(Deferred.await(pending.entered));

		await act(async () => root.unmount());
		roots.splice(roots.indexOf(root), 1);
		await Effect.runPromise(Deferred.await(pending.interrupted));
	});

	it("interrupts the actual session command when its Atom registry is disposed", async () => {
		const session = await createTestGameSession({
			config: prepareGameConfigFn(createJobTestConfig()),
			tickIntervalMs: 60_000,
		});
		sessions.push(session);
		const pending = makePendingCommand();
		commandState.byItemUid.set("item:test", pending.commandFx);
		const game = makeGame(session, "b");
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
		control?.requestFn("item:test");
		await Effect.runPromise(Deferred.await(pending.entered));

		await act(async () => {
			registry.dispose();
			await Effect.runPromise(Deferred.await(pending.interrupted));
		});
	});

	it("interrupts Game A and exposes a fresh result when the Provider moves to Game B", async () => {
		const firstSession = await createTestGameSession({
			config: prepareGameConfigFn(createJobTestConfig()),
			tickIntervalMs: 60_000,
		});
		const secondSession = await createTestGameSession({
			config: prepareGameConfigFn(createJobTestConfig()),
			tickIntervalMs: 60_000,
		});
		sessions.push(firstSession, secondSession);
		const first = makePendingCommand();
		commandState.byItemUid.set("item:a", first.commandFx);
		const gameA = makeGame(firstSession, "c");
		commandState.byItemUid.set("item:b", Effect.succeed("game-b"));
		const gameB = makeGame(secondSession, "d");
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
		retired.requestFn("item:a");
		await Effect.runPromise(Deferred.await(first.entered));

		await act(async () => {
			renderProvider({
				game: gameB,
				observe,
				registry,
				root,
			});
		});
		await Effect.runPromise(Deferred.await(first.interrupted));
		if (control === undefined) throw new Error("Expected Game B spawn control.");
		expect(control.state.kind).toBe("idle");
		control.requestFn("item:b");
		await vi.waitFor(() => {
			if (control === undefined) throw new Error("Expected Game B spawn control.");
			expect(control.state.kind).toBe("success");
		});
		const lateFn = vi.fn();
		commandState.byItemUid.set("item:late", Effect.sync(lateFn));
		await act(async () => retired.requestFn("item:late"));
		expect(lateFn).not.toHaveBeenCalled();
		commandState.byItemUid.set("item:a", Effect.void);
		await act(async () =>
			renderProvider({
				game: gameA,
				observe,
				registry,
				root,
			}),
		);
		await act(async () => control?.requestFn("item:a"));
		await vi.waitFor(() => expect(control?.state.kind).toBe("success"));
		await act(async () => retired.resetFn());
		expect(control.state.kind).toBe("success");
	});

	it("admits a second spawn while the first engine command is still running", async () => {
		const session = await createTestGameSession({
			config: prepareGameConfigFn(createJobTestConfig()),
			tickIntervalMs: 60_000,
		});
		sessions.push(session);
		const bothEntered = Effect.runSync(Deferred.make<void>());
		const releaseBoth = Effect.runSync(Deferred.make<void>());
		let invocation = 0;
		const commandFx = Effect.gen(function* () {
			invocation += 1;
			if (invocation === 2) yield* Deferred.succeed(bothEntered, undefined);
			yield* Deferred.await(releaseBoth);
		});
		commandState.byItemUid.set("item:first", commandFx);
		commandState.byItemUid.set("item:second", commandFx);
		const game = makeGame(session, "overlap");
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
			control?.requestFn("item:first");
			control?.requestFn("item:second");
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
	const session = await createTestGameSession({
		config: prepareGameConfigFn(createJobTestConfig()),
		tickIntervalMs: 60_000,
	});
	sessions.push(session);
	const entered = Effect.runSync(Deferred.make<void>());
	const release = Effect.runSync(Deferred.make<void>());
	const interruptedFn = vi.fn();
	commandState.byItemUid.set(
		"item:metadata",
		Deferred.succeed(entered, undefined).pipe(
			Effect.andThen(Deferred.await(release)),
			Effect.onInterrupt(() => Effect.sync(interruptedFn)),
		),
	);
	const game = makeGame(session, "metadata");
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
		control?.requestFn("item:metadata");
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
