// long-file: 374 lines; one Outcome-settlement navigation owner: mixed rolls, rollback retries, the Default start and round-trip suppression share the owner fixture; the formatter expands the receipts.
import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { z } from "zod";
import { OutcomeRollsSchema } from "~/outcome/schema/OutcomeRollsSchema";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { CounterOutcomeSchema } from "~/outcome/schema/CounterOutcomeSchema";
import { CounterStateSchema } from "~/counter/schema/CounterStateSchema";
import {
	itemOutcome,
	tableFn,
	spaceFn,
	configFn,
	setupFx,
	SettlementTestUids as U,
} from "./OutcomeSettlement.test/fixture";
const counterChangeFn = (delta: number): z.infer<typeof CounterOutcomeSchema> => ({
	type: "counter",
	counterUid: U.charge,
	delta,
});
const ownerCounters = [
	{
		uid: U.charge,
		initial: 8,
		min: 0,
		max: 10,
	},
];
it.effect(
	"retains the complete mixed roll and owner origin while only publishing the last Space",
	() =>
		Effect.gen(function* () {
			const outcome = tableFn([
				{
					type: "playlist",
					playlistUid: U.ambient,
				},
				spaceFn({
					type: "space",
					spaceUid: U.remote,
				}),
				itemOutcome,
				spaceFn({
					type: "space",
					spaceUid: U.room2,
				}),
				{
					type: "playlist",
					playlistUid: U.night,
				},
				counterChangeFn(5),
				counterChangeFn(-10.25),
				counterChangeFn(0.1),
				counterChangeFn(0.2),
			]);
			const config = configFn(outcome, 3, ownerCounters),
				line = config.items[U.owner].production?.lines[0];
			if (line === undefined) throw new Error("Settlement fixture lost its ordinary recipe.");
			const extraRecipes: [
				number,
				OutcomeSchema.Type[],
			][] = [
				[
					901,
					[
						{
							type: "playlist",
							playlistUid: U.night,
						},
					],
				],
				[
					902,
					[
						{
							type: "playlist",
							playlistUid: U.quiet,
						},
					],
				],
				[
					903,
					[
						spaceFn({
							type: "space",
							spaceUid: U.remote,
						}),
					],
				],
			];
			for (const [uid, effects] of extraRecipes)
				config.items[U.owner].production?.lines.push({
					...line,
					uid,
					outcome: tableFn(effects),
				});
			const f = yield* setupFx(config);
			f.startFn();
			const paid = f.engine.readCheckpointFn(),
				events = f.stepFn(),
				after = f.engine.readCheckpointFn();
			expect(after.identityCursor).toBe(paid.identityCursor + 8);
			expect(after.state.items.find(({ id }) => id === f.owner.id)?.revision).toBe(
				paid.identityCursor + 8,
			);
			const room = after.state.spaces.find(
				({ ownerId, creatingDef }) => ownerId === 0 && creatingDef === U.room2,
			);
			if (room === undefined)
				throw new Error("Settlement did not initialize its final destination.");
			expect(after.state).toMatchObject({
				currentSpace: room.id,
				previousSpace: f.owner.location.space,
				currentPlaylistUid: U.night,
			});
			expect(after.state.items.find(({ id }) => id === f.owner.id)?.counters).toEqual({
				[U.charge]: {
					min: 0,
					max: 10,
					value: 0.3,
				},
			});
			expect(
				events
					.filter(({ type }) => type === "counter:changed")
					.map((event) =>
						z
							.object({
								previous: CounterStateSchema,
								state: CounterStateSchema,
							})
							.parse(event),
					),
			).toEqual(
				[
					[
						8,
						10,
					],
					[
						10,
						0,
					],
					[
						0,
						0.1,
					],
					[
						0.1,
						0.3,
					],
				].map(([previous, value]) => ({
					previous: {
						min: 0,
						max: 10,
						value: previous,
					},
					state: {
						min: 0,
						max: 10,
						value,
					},
				})),
			);
			expect(
				after.state.items.find(({ itemUid }) => itemUid === U.reward)?.location.space,
			).toBe(f.owner.location.space);
			expect(events.filter(({ type }) => type === "current-space:changed")).toEqual([
				{
					type: "current-space:changed",
					previousSpace: f.owner.location.space,
					currentSpace: room.id,
				},
			]);
			f.startFn(901);
			expect(
				f
					.stepFn()
					.some(
						({ type }) =>
							type === "counter:changed" || type === "current-space:changed",
					),
			).toBe(false);
			expect(f.engine.readCheckpointFn().state.items).toEqual(after.state.items);
			f.startFn(902);
			f.stepFn();
			expect(f.engine.readCheckpointFn().state.currentPlaylistUid).toBe(U.quiet);
			f.startFn(903);
			f.stepFn();
			expect(f.engine.readCheckpointFn().state.currentSpace).toBe(
				after.state.spaces.find(({ creatingDef }) => creatingDef === U.remote)?.id,
			);
		}),
);
it.effect("rolls navigation back with failed item placement, including repeated retries", () =>
	Effect.gen(function* () {
		const first = tableFn([
			counterChangeFn(5),
			counterChangeFn(-10.25),
			{
				type: "playlist",
				playlistUid: U.ambient,
			},
			spaceFn({
				type: "space",
				spaceUid: U.remote,
			}),
		]);
		const outcome = OutcomeRollsSchema.parse({
			type: "roll",
			roll: readOutcomeRollsFn(first),
		});
		outcome.roll.push({
			chance: 1,
			outcome: [
				{
					type: "remove",
				},
				{
					...itemOutcome,
					quantity: {
						min: 2,
						max: 2,
					},
				},
				spaceFn({
					type: "space",
					spaceUid: U.room2,
				}),
			],
		});
		const f = yield* setupFx(configFn(outcome, 1, ownerCounters));
		f.startFn();
		const paid = f.engine.readCheckpointFn();
		for (let attempt = 0; attempt < 2; attempt++) {
			expect(f.stepFn()).toEqual([]);
			const after = f.engine.readCheckpointFn();
			expect(after.state.items).toEqual(f.initial.state.items);
			expect(after.state.spaces).toEqual(f.initial.state.spaces);
			expect(after.state.currentSpace).toBe(f.initial.state.currentSpace);
			expect(after.state.currentPlaylistUid).toBeUndefined();
			expect(after.state.jobs).toEqual(paid.state.jobs);
		}
	}),
);
it.effect(
	"uses the ordinary immediate Default start and completes Space from a non-current Board",
	() =>
		Effect.gen(function* () {
			const config = configFn(
				tableFn([
					{
						type: "playlist",
						playlistUid: U.ambient,
					},
					spaceFn({
						type: "space",
						spaceUid: U.room2,
					}),
				]),
			);
			const line = config.items[U.owner].production?.lines[0];
			if (line === undefined) throw new Error("Settlement fixture lost its ordinary recipe.");
			line.runtimeMs = 100;
			config.start.initialSpaceUids = [
				U.home,
				U.remote,
			];
			const f = yield* setupFx(config);
			f.engine.resultFn(
				f.engine.commandFn({
					op: "item.activate",
					payload: {
						origin: {
							kind: "tool",
						},
						item: {
							itemId: f.owner.id,
							itemUid: U.owner,
							location: f.owner.location,
						},
					},
				}),
			);
			const queued = f.engine.readCheckpointFn();
			expect(queued.state.currentSpace).toBe(f.initial.state.currentSpace);
			expect(queued.state.currentPlaylistUid).toBeUndefined();
			expect(queued.state.jobs).toHaveLength(1);
			const remote = queued.state.spaces.find(
				({ ownerId, creatingDef }) => ownerId === 0 && creatingDef === U.remote,
			);
			if (remote === undefined)
				throw new Error("Settlement fixture lost its presented Board.");
			f.engine.resultFn(
				f.engine.commandFn({
					op: "studio.showSpace",
					payload: {
						space: remote.id,
					},
				}),
			);
			const events = f.stepFn(),
				after = f.engine.readCheckpointFn();
			const target = after.state.spaces.find(
				({ ownerId, creatingDef }) => ownerId === 0 && creatingDef === U.room2,
			);
			if (target === undefined)
				throw new Error("Settlement did not initialize its destination.");
			expect(after.state).toMatchObject({
				currentSpace: target.id,
				currentPlaylistUid: U.ambient,
				jobs: [],
			});
			expect(events.filter(({ type }) => type === "current-space:changed")).toEqual([
				{
					type: "current-space:changed",
					previousSpace: remote.id,
					currentSpace: target.id,
				},
			]);
		}),
);
it.effect("does not publish a round-trip Space event or apply rejected Space outcomes", () =>
	Effect.gen(function* () {
		const config = configFn(
			tableFn([
				spaceFn({
					type: "space",
					spaceUid: U.room2,
				}),
				spaceFn({
					type: "space",
					spaceUid: U.home,
				}),
				{
					...spaceFn({
						type: "space",
						spaceUid: U.missingRoom3,
					}),
					available: U.ownerReward,
				},
			]),
		);
		const line = config.items[U.owner].production?.lines[0];
		if (line === undefined) throw new Error("Roundtrip fixture lost its recipe.");
		config.items[U.owner].production?.lines.push({
			...line,
			uid: 901,
			outcome: tableFn([
				{
					...spaceFn({
						type: "space",
						spaceUid: U.missingRoom3,
					}),
					available: U.ownerNighttime,
				},
			]),
		});
		const f = yield* setupFx(config);
		f.startFn(901);
		expect(f.stepFn().some(({ type }) => type === "current-space:changed")).toBe(false);
		f.startFn();
		const events = f.stepFn(),
			after = f.engine.readCheckpointFn();
		expect(after.state.currentSpace).toBe(f.initial.state.currentSpace);
		expect(after.state.previousSpace).toBeUndefined();
		expect(events.some(({ type }) => type === "current-space:changed")).toBe(false);
		expect(after.state.spaces.some(({ creatingDef }) => creatingDef === U.missingRoom3)).toBe(
			false,
		);
	}),
);
