import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createTestConfigFn } from "~test/game-config/support/createTestConfigFn";
import { restoreEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";

const U = {
	forge: 11,
	home: 21,
	line: 101,
} as const;
const config = createTestConfigFn({
	start: {
		timeOfDayMs: 43_200_000,
		currentSpaceUid: U.home,
		initialSpaceUids: [
			U.home,
		],
	},
	items: [
		{
			uid: U.forge,
			ui: "production",
			production: {
				lines: [
					{
						uid: U.line,
						title: "Run",
						input: [],
						outcome: {
							type: "sequence",
							outcome: [],
						},
						runtimeMs: 1_000,
						ui: "default",
					},
				],
			},
		},
	],
	spaces: [
		{
			uid: U.home,
			width: 3,
			height: 1,
		},
	],
});
const itemFn = (id: number, x: number) => ({
	id,
	itemUid: U.forge,
	location: {
		space: 100,
		position: {
			x,
			y: 0,
		},
	},
	revision: id + 1000,
});
const owner = itemFn(201, 0);
const survivor = itemFn(202, 1);
const peer = itemFn(203, 2);

it.effect(
	"removes the exact owner and its paid work without disturbing surviving stateful Board identities",
	() =>
		Effect.gen(function* () {
			const fixture = yield* restoreEngineFixtureFx(prepareGameConfigFn(config), {
				sequence: 0,
				identityCursor: 2000,
				random: [
					1,
					2,
					3,
					4,
				],
				state: {
					cheats: {
						everEnabled: false,
						speedUpGameplay: false,
					},
					timeOfDayMs: 43_200_000,
					currentSpace: 100,
					spaces: [
						{
							id: 100,
							ownerId: 0,
							creatingDef: U.home,
							activeDef: U.home,
						},
					],
					items: [
						owner,
						survivor,
						peer,
					],
					jobs: [
						{
							id: 301,
							ownerItemId: owner.id,
							productionUid: U.line,
							durationMs: 1000,
							remainingMs: 500,
						},
					],
				},
			});
			const before = fixture.readCheckpointFn();
			const terminal = before.state.items.find((item) => item.id === owner.id);
			expect(terminal).toBeDefined();
			const reply = fixture.removeFn(owner.id);
			expect(reply.outcome).toEqual({
				kind: "ok",
				result: terminal,
			});
			const after = fixture.readCheckpointFn();
			expect(after.state.items).toEqual([
				survivor,
				peer,
			]);
			expect(after.state.jobs).toEqual([]);
			expect(reply.events).toEqual([
				{
					type: "item:disappeared",
					space: owner.location.space,
					itemId: owner.id,
					itemUid: owner.itemUid,
					location: owner.location,
				},
				{
					type: "job:aborted",
					space: owner.location.space,
					jobId: 301,
					ownerItemId: owner.id,
					itemUid: owner.itemUid,
					productionUid: U.line,
					reason: "owner-removed",
				},
				{
					type: "item:removed",
					snapshot: terminal,
				},
			]);
			expect(before.state.jobs).toHaveLength(1);
			expect(after.random).toEqual(before.random);
			expect(after.sequence).toBe(before.sequence + 1);
		}),
);
