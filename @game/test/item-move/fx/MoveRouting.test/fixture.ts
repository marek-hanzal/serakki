import { Effect } from "effect";
import { expect } from "vitest";
import type { z } from "zod";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import {
	InteractionTestUids as U,
	createInteractionTestConfig,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { GameRandomStateSchema } from "~/game-random/schema/GameRandomStateSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";

const L = {
	contact: 701,
	counter: 702,
	untouched: 703,
	pulse: 704,
} as const;
const counters = [
	{
		uid: L.counter,
		initial: 0,
		min: 0,
		max: 10,
	},
];
/** Each participant accepts one contact; a second contact on either side rejects the Move. */
const once = {
	type: "sequence" as const,
	available: L.untouched,
	outcome: [
		{
			type: "counter" as const,
			counterUid: L.counter,
			delta: 1,
		},
	],
};
export const approach = {
	type: "move",
	target: {
		type: "item",
		itemUid: U.target,
	},
} as const;

export namespace createRoutingFixtureFx {
	export interface Props {
		/** One string per row: `#` masks a cell, digit N authors `items[N]` and any other mark is a free cell. */
		readonly map: readonly string[];
		/** Authored in index order, so runtime identities follow the index, not the map position. */
		readonly items: readonly number[];
		readonly outcome: readonly z.input<typeof OutcomeSchema>[];
	}
}

const configFn = ({ map, items, outcome }: createRoutingFixtureFx.Props) => {
	const cells = map.flatMap((row, y) =>
		Array.from(row, (mark, x) => ({
			mark,
			x,
			y,
		})),
	);
	const base = createInteractionTestConfig({
		board: {
			width: map[0]?.length ?? 0,
			height: map.length,
		},
		rule: {
			uid: L.contact,
			on: "apply",
			selector: {
				type: "item",
				itemUid: U.target,
			},
			dragged: once,
			receiver: once,
		},
	});
	return GameConfigSchema.parse({
		...base,
		counters: [
			{
				uid: L.counter,
				title: "Contacts",
			},
		],
		items: {
			...base.items,
			[U.source]: {
				...base.items[U.source],
				counters,
				conditions: [
					{
						uid: L.untouched,
						title: "Untouched",
						root: {
							type: "counter",
							counterUid: L.counter,
							max: 0,
						},
					},
				],
				interval: [
					{
						uid: L.pulse,
						intervalMs: 100,
						type: "sequence",
						outcome,
					},
				],
			},
			[U.target]: {
				...base.items[U.target],
				counters,
			},
		},
		spaces: base.spaces.map((space) =>
			space.uid === U.home
				? {
						...space,
						mask: cells
							.filter(({ mark }) => mark === "#")
							.map(({ x, y }) => ({
								x,
								y,
							})),
						board: items.map((itemUid, index) => {
							const cell = cells.find(({ mark }) => mark === String(index));
							if (cell === undefined) throw new Error(`Map lost item ${index}.`);
							return {
								itemUid,
								x: cell.x,
								y: cell.y,
							};
						}),
					}
				: space,
		),
	});
};

/** The source's Interval runs exactly one Move attempt per simulation step. */
export const createRoutingFixtureFx = Effect.fn("createRoutingFixtureFx")(function* (
	props: createRoutingFixtureFx.Props,
	random: GameRandomStateSchema.Type = [
		1,
		2,
		3,
		4,
	],
) {
	const engine = yield* createEngineFixtureFx({
		config: prepareGameConfigFn(configFn(props)),
		initial: {
			kind: "new",
			random,
		},
	});
	expect(
		engine.commandFn({
			op: "game.start",
			payload: {},
		}).outcome.kind,
	).toBe("ok");
	const initial = engine.readCheckpointFn();
	const itemsFn = () => engine.readCheckpointFn().state.items;
	return {
		...engine,
		initial,
		ids: initial.state.items.map(({ id }) => id),
		/** The Board location of a mark in the authored map. */
		markFn: (mark: string) => {
			const y = props.map.findIndex((row) => row.includes(mark));
			if (y < 0) throw new Error(`Map has no ${mark}.`);
			return {
				space: initial.state.currentSpace,
				position: {
					x: props.map[y].indexOf(mark),
					y,
				},
			};
		},
		locationFn: (id: number) => itemsFn().find((item) => item.id === id)?.location,
		countersFn: () => itemsFn().map((item) => item.counters?.[L.counter]?.value),
		stepFn: () => {
			const reply = engine.commandFn({
				op: "simulation.advance",
				payload: {
					steps: 1,
				},
			});
			expect(reply.outcome.kind).toBe("ok");
			return reply;
		},
	};
});
