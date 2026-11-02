import { Effect } from "effect";
import { expect, it } from "vitest";
import { constantConditions } from "~test/condition/support/constantConditions";
import { useGameFx } from "~test/support/useGameFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { resolveItemOutcomeFx } from "~/outcome/fx/resolveItemOutcomeFx";
import { applyOutcomeFx } from "~/outcome/fx/applyOutcomeFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import type { DropTargetSchema } from "~/outcome/schema/DropTargetSchema";
import {
	configFn,
	dropFn,
	spawnFx,
	locationFn,
	applyFx,
} from "./PositionedItemInteraction.test/fixture";

const home = readSpaceInstanceIdFn({
	spaceUid: "home",
});
const remote = readSpaceInstanceIdFn({
	spaceUid: "remote",
});
const targetedFn = (target: DropTargetSchema.Type, quantity = 2) => {
	const { position: _position, destination: _destination, ...spawn } = dropFn(quantity);
	return {
		...spawn,
		target,
	};
};
const local = {
	type: "query",
	query: {
		selector: {
			type: "item",
			itemUid: "target",
		},
		distance: "any",
	},
} satisfies DropTargetSchema.Type;
const remoteTarget = {
	type: "space",
	spaceUid: "remote",
	selector: {
		type: "item",
		itemUid: "target",
	},
} satisfies DropTargetSchema.Type;

it("selects pinned local targets from the actual origin and remote targets by cell without a fabricated distance", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* spawnFx("local-right", "target", 3, home);
			yield* spawnFx("local-left", "target", 1, home);
			yield* spawnFx("remote-right", "target", 3, remote);
			yield* spawnFx("remote-left", "target", 0, remote);
			const pinned = yield* readRuntimeFx();
			const origin = locationFn(2, home);
			const resolveFx = (target: DropTargetSchema.Type) =>
				resolveItemOutcomeFx({
					definitions: {
						uid: "author",
						...constantConditions,
					},
					outcome: targetedFn(target),
					origin,
				});
			const nearest = yield* resolveFx(local);
			const distant = yield* resolveFx(remoteTarget);
			yield* spawnFx("new-nearer", "target", 2, home);
			const stillPinned = yield* resolveFx(local).pipe(
				Effect.provideService(RuntimeFx, {
					read: Effect.succeed(pinned),
				}),
			);
			const current = yield* resolveFx(local);
			return {
				nearest,
				distant,
				stillPinned,
				current,
			};
		}).pipe(
			useGameFx({
				config: configFn(),
			}),
		),
	);
	expect(result.nearest).toMatchObject({
		target: {
			itemId: "local-left",
			location: locationFn(1, home),
		},
	});
	expect(result.distant).toMatchObject({
		target: {
			itemId: "remote-left",
			location: locationFn(0, remote),
		},
	});
	expect(result.stillPinned).toEqual(result.nearest);
	expect(result.current).toMatchObject({
		target: {
			itemId: "new-nearer",
		},
	});
});

it("spawns the complete quantity then interactions only its first planned identity with the selected remote Item", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* spawnFx("target", "target", 1);
			yield* applyFx([
				targetedFn(remoteTarget),
			]);
			return yield* (yield* CommittedTransitionsFx).read;
		}).pipe(
			useGameFx({
				config: configFn(),
			}),
		),
	);
	expect(result.runtime.items).toHaveLength(2);
	expect(result.runtime.items).toEqual(
		expect.arrayContaining(
			[
				{
					item: {
						uid: "result",
					},
					location: locationFn(1),
				},
				{
					item: {
						uid: "source",
					},
					location: locationFn(2),
				},
			].map((item) =>
				expect.objectContaining({
					...item,
					item: expect.objectContaining(item.item),
				}),
			),
		),
	);
	expect(result.events.filter((event) => event.type === "item:interacted")).toHaveLength(1);
});

it("blocks a stale captured target without redirecting to another occupant, definition or position", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* spawnFx("chosen", "target", 1);
			const runtime = yield* readRuntimeFx();
			const resolved = yield* resolveItemOutcomeFx({
				definitions: {
					uid: "author",
					...constantConditions,
				},
				outcome: targetedFn(remoteTarget),
				origin: locationFn(0, home),
			});
			if (resolved?.type !== "item") throw Error("Expected resolved spawn");
			const chosen = runtime.items.find((item) => item.id === "chosen");
			if (chosen?.location.scope !== "board") throw Error("Expected target");
			const results = [];
			for (const items of [
				[
					{
						...chosen,
						id: "successor",
					},
				],
				[
					{
						...chosen,
						location: locationFn(2),
					},
				],
				[
					{
						...chosen,
						item: {
							...chosen.item,
							uid: "result",
						},
					},
				],
				[],
			])
				results.push(
					yield* applyOutcomeFx({
						outcome: resolved,
						origin: locationFn(0, home),
						runtime: {
							...runtime,
							items,
						},
					}),
				);
			return results;
		}).pipe(
			useGameFx({
				config: configFn(),
			}),
		),
	);
	expect(result).toHaveLength(4);
	for (const blocked of result)
		expect(blocked).toMatchObject({
			type: "block",
			error: {
				_tag: "DropDestinationUnavailableError",
				reason: "changed-target",
			},
		});
});

it("retains missing targets until ordered application, and reports invalid references as configuration errors", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* spawnFx("home-item", "target", 1, home);
			const store = yield* CommittedTransitionsFx;
			const before = yield* store.read;
			const blocked = yield* applyFx([
				targetedFn(remoteTarget),
			]).pipe(Effect.result);
			expect(yield* store.read).toBe(before);
			const invalid = yield* resolveItemOutcomeFx({
				definitions: {
					uid: "author",
					...constantConditions,
				},
				outcome: targetedFn({
					...remoteTarget,
					spaceUid: "missing",
				}),
				origin: locationFn(0, home),
			}).pipe(Effect.result);
			return {
				blocked,
				invalid,
			};
		}).pipe(
			useGameFx({
				config: configFn(),
			}),
		),
	);
	expect(result.blocked).toMatchObject({
		_tag: "Failure",
		failure: {
			_tag: "DropDestinationUnavailableError",
			reason: "missing-target",
		},
	});
	expect(result.invalid).toMatchObject({
		_tag: "Failure",
		failure: {
			_tag: "DropTargetReferenceError",
			reason: "missing-space",
		},
	});
});
