import { Effect } from "effect";
import { expect, it } from "vitest";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import {
	InteractionTestUids as U,
	createInteractionTestConfig,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

const L = {
	counter: 701,
	capped: 702,
	blocked: 703,
} as const;
const tail = [
	...Array.from(
		{
			length: 130,
		},
		() => ({
			type: "move",
		}),
	),
	{
		type: "counter",
		counterUid: L.counter,
		delta: 1,
	},
	{
		type: "time",
		time: 720,
	},
];
const lineFn = (uid: number, outcome: readonly unknown[]) => ({
	uid,
	title: "Wander",
	runtimeMs: 0,
	input: [],
	outcome: {
		type: "sequence",
		outcome,
	},
});
const config = (() => {
	const base = createInteractionTestConfig({
		board: {
			width: 4,
			height: 4,
		},
		rule: {
			uid: 704,
			on: "apply",
			selector: {
				type: "item",
				itemUid: U.target,
			},
		},
	});
	return GameConfigSchema.parse({
		...base,
		counters: [
			{
				uid: L.counter,
				title: "Counter",
			},
		],
		start: {
			...base.start,
			time: 0,
		},
		items: {
			...base.items,
			[U.source]: {
				...base.items[U.source],
				interactions: undefined,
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
								itemUid: U.output,
								quantity: {
									min: 16,
									max: 16,
								},
							},
						]),
					],
				},
			},
		},
		spaces: base.spaces.map((space) =>
			space.uid === U.home
				? {
						...space,
						mask: [
							{
								x: 3,
								y: 3,
							},
						],
						board: [
							{
								itemUid: U.source,
								x: 0,
								y: 0,
							},
						],
					}
				: space,
		),
	});
})();

const sessionFx = Effect.fn(function* () {
	const engine = yield* createEngineFixtureFx({
		config: prepareGameConfigFn(config),
	});
	expect(
		engine.commandFn({
			op: "game.start",
			payload: {},
		}).outcome.kind,
	).toBe("ok");
	const owner = engine.readCheckpointFn().state.items[0];
	if (owner === undefined) throw new Error("Allowance fixture lost its owner.");
	return {
		...engine,
		runFn: (productionUid: number) => {
			expect(
				engine.commandFn({
					op: "production.start",
					payload: {
						origin: {
							kind: "tool",
						},
						ownerItemId: owner.id,
						productionUid,
					},
				}).outcome.kind,
			).toBe("ok");
			const before = engine.readCheckpointFn();
			const reply = engine.commandFn({
				op: "simulation.advance",
				payload: {
					steps: 1,
				},
			});
			expect(reply.outcome.kind).toBe("ok");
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

it("caps each plan at 128 Moves, still settles its tail and grants every invocation a fresh allowance", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const capped = yield* sessionFx(),
					first = capped.runFn(L.capped);
				expect(movedFn(first.reply.events)).toBe(128);
				expect(first.after.state.jobs).toEqual([]);
				expect(first.after.state.time).toBe(720);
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
				expect(blocked.after.state.time).toBeLessThan(720);
				expect(blocked.after.random).toEqual(first.after.random);
				expect(blocked.after.identityCursor).toBe(first.after.identityCursor);
			}),
		),
	);
});
