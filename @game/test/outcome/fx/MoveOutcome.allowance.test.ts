import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { z } from "zod";
import { createStartedEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { createTestConfigFn } from "~test/game-config/support/createTestConfigFn";

const L = {
	owner: 11,
	output: 14,
	home: 101,
	counter: 701,
	capped: 702,
	blocked: 703,
} as const;
const tail: z.input<typeof OutcomeSchema>[] = [
	...Array.from(
		{
			length: 130,
		},
		() => ({
			type: "move" as const,
		}),
	),
	{
		type: "counter",
		counterUid: L.counter,
		delta: 1,
	},
	{
		type: "time",
		timeOfDayMs: 43_200_000,
	},
];
const lineFn = (uid: number, outcome: z.input<typeof OutcomeSchema>[]) => ({
	uid,
	title: "Wander",
	runtimeMs: 0,
	input: [],
	outcome: {
		type: "sequence" as const,
		outcome,
	},
});
const config = createTestConfigFn({
	counters: [
		{
			uid: L.counter,
			title: "Counter",
		},
	],
	items: [
		{
			uid: L.owner,
			counters: [
				{
					uid: L.counter,
					initial: 5,
					min: 0,
					max: 10,
				},
			],
			production: {
				lines: [
					lineFn(L.capped, tail),
					// Sixteen outputs cannot fit beside the owner on the fifteen open cells.
					lineFn(L.blocked, [
						...tail,
						{
							type: "item",
							subject: "item",
							itemUid: L.output,
							quantity: {
								min: 16,
								max: 16,
							},
						},
					]),
				],
			},
		},
		{
			uid: L.output,
		},
	],
	spaces: [
		{
			uid: L.home,
			width: 4,
			height: 4,
			mask: [
				{
					x: 3,
					y: 3,
				},
			],
			board: [
				{
					itemUid: L.owner,
					x: 0,
					y: 0,
				},
			],
		},
	],
	start: {
		timeOfDayMs: 0,
		currentSpaceUid: L.home,
		initialSpaceUids: [
			L.home,
		],
	},
});

const sessionFx = Effect.fn(function* () {
	const engine = yield* createStartedEngineFixtureFx({
		config: prepareGameConfigFn(config),
	});
	const owner = engine.readCheckpointFn().state.items[0];
	if (owner === undefined) throw new Error("Allowance fixture lost its owner.");
	return {
		runFn: (productionUid: number) => {
			engine.resultFn(engine.startLineFn(owner.id, productionUid));
			const before = engine.readCheckpointFn();
			const reply = engine.advanceFn();
			engine.resultFn(reply);
			const after = engine.readCheckpointFn();
			return {
				before,
				reply,
				after,
				owner: after.state.items.find(({ id }) => id === owner.id),
			};
		},
	};
});

const movedFn = (events: readonly unknown[]) =>
	events.filter((event) => Reflect.get(Object(event), "type") === "item:moved").length;
const cellFn = (x: number, y: number) => ({
	x,
	y,
});

it.effect(
	"caps each plan at 128 Moves, still settles its tail and grants every invocation a fresh allowance",
	() =>
		Effect.gen(function* () {
			const capped = yield* sessionFx(),
				first = capped.runFn(L.capped);
			expect(movedFn(first.reply.events)).toBe(128);
			expect(first.after.state.jobs).toEqual([]);
			expect(first.after.state.timeOfDayMs).toBe(43_200_000);
			expect(first.owner?.counters?.[L.counter]?.value).toBe(6);
			expect(first.owner?.location.position).toEqual(cellFn(1, 2));
			expect(first.after.random).toEqual([
				40867058,
				603748920,
				3375649338,
				1582863382,
			]);
			const second = capped.runFn(L.capped);
			expect(movedFn(second.reply.events)).toBe(128);
			expect(second.owner?.counters?.[L.counter]?.value).toBe(7);
			expect(second.owner?.location.position).toEqual(cellFn(3, 1));
			expect(second.after.random).toEqual([
				2793979427,
				4181825333,
				491352810,
				460555274,
			]);
			// A late capacity refusal discards the capped Moves and the tail but keeps their draws and IDs.
			const blocked = (yield* sessionFx()).runFn(L.blocked);
			expect(blocked.reply.events).toEqual([]);
			expect(blocked.after.state.items).toEqual(blocked.before.state.items);
			expect(blocked.after.state.jobs).toEqual(blocked.before.state.jobs);
			expect(blocked.after.state.jobs).toHaveLength(1);
			expect(blocked.after.state.timeOfDayMs).toBeLessThan(43_200_000);
			expect(blocked.after.random).toEqual(first.after.random);
			expect(blocked.after.identityCursor).toBe(first.after.identityCursor);
		}),
);
