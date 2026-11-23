import { scheduleTask } from "@effect/atom-react";
import { Deferred, Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterEach, expect, it, vi } from "vitest";

import { CheatItemSpawnCommandAtom } from "~/game-cheat/atom/CheatItemSpawnCommandAtom";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { PlayableGame } from "~/playable-game/type/PlayableGame";
import { createGameEngineFixture } from "~test/game-presentation/support/createGameEngineFixture";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";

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
		if (request.op !== "item.spawn") throw new Error("Unexpected operation");
		const commandFx = commandState.byItemUid.get(request.payload.itemUid);
		if (commandFx === undefined) throw new Error("Missing spawn command.");
		return commandFx;
	},
}));

const registries: AtomRegistry.AtomRegistry[] = [];
const sessions: PlayableGame[] = [];
const releases: Deferred.Deferred<void>[] = [];

afterEach(async () => {
	for (const release of releases.splice(0)) Effect.runSync(Deferred.succeed(release, undefined));
	for (const registry of registries.splice(0)) registry.dispose();
	for (const session of sessions.splice(0)) await Effect.runPromise(session.disposeWithoutSaveFx);
	commandState.byItemUid.clear();
});

const makeRegistryFn = () => {
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	registries.push(registry);
	return registry;
};

const mountFn = (game: PlayableGame, registry = makeRegistryFn()) => {
	const atom = CheatItemSpawnCommandAtom(game);
	registry.mount(atom);
	return {
		registry,
		spawnFn: (itemUid: number) =>
			registry.set(atom, {
				kind: "spawn",
				itemUid,
			}),
		readFn: () => registry.get(atom),
	};
};

const createGameFn = () => {
	const { game } = createGameEngineFixture(prepareGameConfigFn(createJobTestConfig()));
	sessions.push(game);
	return game;
};

const makePendingCommandFn = () => {
	const entered = Effect.runSync(Deferred.make<void>());
	const release = Effect.runSync(Deferred.make<void>());
	const settled = Effect.runSync(Deferred.make<void>());
	const interruptedFn = vi.fn();
	releases.push(release);
	return {
		commandFx: Deferred.succeed(entered, undefined).pipe(
			Effect.andThen(Deferred.await(release)),
			Effect.tap(() => Deferred.succeed(settled, undefined)),
			Effect.onInterrupt(() => Effect.sync(interruptedFn)),
		),
		entered,
		release,
		settled,
		interruptedFn,
	};
};

it("settles an accepted spawn after its registry is disposed", async () => {
	const pending = makePendingCommandFn();
	commandState.byItemUid.set(601, pending.commandFx);
	const { registry, spawnFn } = mountFn(createGameFn());
	spawnFn(601);
	await Effect.runPromise(Deferred.await(pending.entered));
	registry.dispose();
	Effect.runSync(Deferred.succeed(pending.release, undefined));
	await Effect.runPromise(Deferred.await(pending.settled));
	expect(pending.interruptedFn).not.toHaveBeenCalled();
});

it("admits a second spawn while the first command reply is pending", async () => {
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
	const { spawnFn, readFn } = mountFn(createGameFn());
	spawnFn(605);
	spawnFn(606);
	await Effect.runPromise(Deferred.await(bothEntered));
	expect(invocation).toBe(2);
	await Effect.runPromise(Deferred.succeed(releaseBoth, undefined));
	await vi.waitFor(() => expect(readFn().kind).toBe("success"));
});

it("keeps Game A's late rejection out of Game B's spawn state", async () => {
	const first = makePendingCommandFn();
	commandState.byItemUid.set(
		602,
		first.commandFx.pipe(Effect.andThen(Effect.fail(new Error("Game A rejected.")))),
	);
	commandState.byItemUid.set(603, Effect.void);
	// Production keeps every exact Game's spawn Atom in one renderer registry.
	const registry = makeRegistryFn();
	const gameA = mountFn(createGameFn(), registry);
	const gameB = mountFn(createGameFn(), registry);
	gameA.spawnFn(602);
	await Effect.runPromise(Deferred.await(first.entered));
	expect(gameB.readFn().kind).toBe("idle");
	gameB.spawnFn(603);
	await vi.waitFor(() => expect(gameB.readFn().kind).toBe("success"));
	Effect.runSync(Deferred.succeed(first.release, undefined));
	await vi.waitFor(() => expect(gameA.readFn().kind).toBe("error"));
	expect(first.interruptedFn).not.toHaveBeenCalled();
	expect(gameB.readFn().kind).toBe("success");
});
