import { constantOutcomeConditions } from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect, Random } from "effect";
import { expect, it } from "vitest";
import { createTestGameSession } from "~test/support/createTestGameSession";
import { useGameFx } from "~test/support/useGameFx";
import { tableFn } from "~test/outcome/fx/OutcomeSettlement.test/fixture";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import { config, prepareFx, readFx, savedStateFx } from "./settleJobRuntimeFx.move.test/fixture";

it("destroys reservations and their nested rooms rather than rescuing them after their home room dies", () => {
	let identity = 0;
	const result = Effect.runSync(
		Effect.gen(function* () {
			const prepared = yield* prepareFx;
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			return {
				prepared,
				transition: yield* readFx,
				saved: yield* savedStateFx,
			};
		}).pipe(
			useGameFx({
				config,
			}),
			Effect.provideService(
				RuntimeIdentityFx,
				Effect.sync(() => `destroy-${identity++}`),
			),
			Random.withSeed("destroy-reservations"),
		),
	);
	const { prepared, transition, saved } = result;
	expect(saved.jobs).toEqual([]);
	expect(saved.items.map((item) => item.id)).toEqual([
		prepared.walkerId,
	]);
	expect(saved.items[0].location).toMatchObject({
		scope: "board",
		space: readSpaceInstanceIdFn({
			spaceUid: "room-7",
		}),
	});
	expect(saved.spaceUidByInstance).toEqual({
		[readSpaceInstanceIdFn({
			spaceUid: "initial",
		})]: "cleared",
		[readSpaceInstanceIdFn({
			spaceUid: "room-7",
		})]: "room-7",
	});
	for (const id of [
		prepared.toolId,
		prepared.innerId,
		prepared.keptId,
	]) {
		expect(
			transition.events.filter(
				(event) => event.type === "item:removed" && event.snapshot.id === id,
			),
		).toHaveLength(1);
		expect(
			transition.events.some((event) => event.type === "item:placed" && event.itemId === id),
		).toBe(false);
	}
	expect(
		transition.events.some(
			(event) =>
				event.type === "item:expired" ||
				event.type === "item:depleted" ||
				event.type === "item:spawned" ||
				event.type === "item:discarded",
		),
	).toBe(false);
});
it.each([
	"awake",
	"sleeping",
] as const)(
	"returns reservations across Spaces to a surviving %s owner while Item outcomes keep their captured origin",
	(ownerState) => {
		const current = structuredClone(config);
		delete current.items.portal.merge![0].outcome;
		current.items.walker.lines[0].outcome = tableFn([
			{
				type: "move",
				distance: "close",
				...constantOutcomeConditions,
			},
			...(ownerState === "sleeping"
				? [
						{
							type: "stack" as const,
							itemUid: "walker",
							...constantOutcomeConditions,
						},
					]
				: []),
			{
				type: "item",
				itemUid: "forbidden",
				quantity: {
					min: 1,
					max: 1,
				},
				placement: "drop",
				...constantOutcomeConditions,
			},
		]);
		let identity = 0;
		const result = Effect.runSync(
			Effect.gen(function* () {
				const prepared = yield* prepareFx;
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				return {
					prepared,
					saved: yield* savedStateFx,
				};
			}).pipe(
				useGameFx({
					config: current,
				}),
				Effect.provideService(
					RuntimeIdentityFx,
					Effect.sync(() => `survive-${identity++}`),
				),
				Random.withSeed("surviving-rooms"),
			),
		);
		const { prepared, saved } = result;
		const owner = saved.items.find((item) => item.id === prepared.walkerId)!;
		if (ownerState === "sleeping") {
			expect(owner.location.scope).toBe("stack");
			if (owner.location.scope !== "stack") throw new Error("Expected sleeping moved owner.");
			const successorId = owner.location.ownerItemId;
			expect(saved.items.find((item) => item.id === successorId)?.location).toMatchObject({
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "room-7",
				}),
			});
		} else expect(owner.location.scope).toBe("board");
		const returned = saved.items.find((item) => item.id === prepared.toolId)!;
		expect(returned.location).toMatchObject({
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: "room-7",
			}),
		});
		expect(returned.inventories).toEqual(
			prepared.state.items.find((item) => item.id === prepared.toolId)!.inventories,
		);
		expect(saved.items.find((item) => item.id === prepared.innerId)?.inventories).toEqual(
			prepared.state.items.find((item) => item.id === prepared.innerId)!.inventories,
		);
		expect(saved.jobs.some((job) => job.ownerItemId === prepared.keptId)).toBe(true);
		expect(saved.items.find((item) => item.itemUid === "forbidden")?.location).toMatchObject({
			scope: "board",
			space: prepared.room,
		});
	},
);
it("does not save a detached reservation or its contents after destructive Move in a hydrated session", async () => {
	let identity = 0;
	const prepared = Effect.runSync(
		prepareFx.pipe(
			useGameFx({
				config,
			}),
			Effect.provideService(
				RuntimeIdentityFx,
				Effect.sync(() => `saved-${identity++}`),
			),
			Random.withSeed("saved-reservations"),
		),
	);
	const saves: StateSchema.Type[] = [];
	const session = await createTestGameSession({
		config: prepareGameConfigFn(config),
		state: prepared.state,
		tickIntervalMs: 60000,
		save: {
			intervalMs: 60000,
			writeFx: (state) =>
				Effect.sync(() => {
					saves.push(state);
				}),
		},
	});
	try {
		await session.runFn(
			advanceRuntimeElapsedFx({
				elapsedMs: 100,
			}),
		);
		const expected = await session.runFn(savedStateFx);
		expect(session.getFatalErrorFn()).toBeNull();
		await Effect.runPromise(session.flushSaveFx);
		expect(saves.at(-1)).toEqual(expected);
		expect(expected.items.map((item) => item.id)).toEqual([
			prepared.walkerId,
		]);
		expect(expected.spaceUidByInstance).toEqual({
			[readSpaceInstanceIdFn({
				spaceUid: "initial",
			})]: "cleared",
			[readSpaceInstanceIdFn({
				spaceUid: "room-7",
			})]: "room-7",
		});
	} finally {
		await Effect.runPromise(session.disposeWithoutSaveFx);
	}
});
