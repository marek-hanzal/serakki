// long-file: 261 lines; one Order world: the forge recipes, ordering water and their setup are read together by every Order scenario; the formatter expands the literals.
import { Effect } from "effect";
import type { z } from "zod";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { OrderOutcomeSchema } from "~/outcome/schema/OrderOutcomeSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import { createStartedEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { createTestConfigFn } from "~test/game-config/support/createTestConfigFn";

export const OrderTestUids = {
	forge: 11,
	water: 12,
	tool: 13,
	home: 21,
	remote: 23,
	/** Not a forge Line; an Order naming it is an invalid recipe. */
	line: 101,
	coins: 201,
	coinCost: 202,
	fast: 203,
	slow: 204,
	orders: 205,
	waterLine: 801,
	daytime: 1011,
} as const;
const O = OrderTestUids;
export const order: z.infer<typeof OrderOutcomeSchema> = {
	type: "order",
	target: {
		type: "query",
		itemUid: O.forge,
		distance: "far",
	},
	productionUid: O.slow,
};
export const productionUid = order.productionUid;
type Board = z.input<typeof SpaceSchema>["board"];
/** The ordering water, a tool ticket below it, and the near and far forge. */
const defaultBoard: Board = [
	{
		itemUid: O.water,
		x: 0,
		y: 0,
	},
	{
		itemUid: O.tool,
		x: 0,
		y: 1,
	},
	{
		itemUid: O.forge,
		x: 1,
		y: 0,
	},
	{
		itemUid: O.forge,
		x: 2,
		y: 0,
	},
];

export namespace configFn {
	export interface Props {
		/** The forge recipes require three water from anywhere on the Board. */
		readonly material?: boolean;
		readonly height?: number;
		readonly board?: {
			readonly home?: Board;
			readonly remote?: Board;
		};
	}
}

/**
 * A forge with a fast and a slow recipe, each paid by three Coins, and water ordering the slow
 * recipe from an Interval while it is daytime.
 */
export const configFn = ({ material = false, height = 2, board = {} }: configFn.Props = {}) => {
	const recipe = {
		title: "Run",
		available: O.coinCost,
		input: material
			? [
					{
						type: "materials" as const,
						query: {
							distance: "far" as const,
							selector: {
								type: "item" as const,
								itemUid: O.water,
							},
						},
						quantity: 3,
					},
				]
			: [],
		outcome: {
			type: "sequence" as const,
			outcome: [
				{
					type: "counter" as const,
					counterUid: O.coins,
					delta: -3,
				},
			],
		},
		ui: "default" as const,
	};
	return createTestConfigFn({
		counters: [
			{
				uid: O.coins,
				title: "Coins",
			},
		],
		items: [
			{
				uid: O.forge,
				ui: "production",
				conditions: [
					{
						uid: O.coinCost,
						title: "Enough coins",
						root: {
							type: "counter",
							counterUid: O.coins,
							min: 3,
						},
					},
				],
				counters: [
					{
						uid: O.coins,
						initial: 5,
						min: 0,
					},
				],
				production: {
					lines: [
						{
							...recipe,
							runtimeMs: 100,
							uid: O.fast,
						},
						{
							...recipe,
							runtimeMs: 500,
							uid: O.slow,
						},
					],
				},
			},
			{
				uid: O.water,
				ui: "production",
				conditions: [
					{
						uid: O.daytime,
						title: "Daytime",
						root: {
							type: "time",
							min: 36_000_000,
							max: 54_000_000,
						},
					},
				],
				interval: [
					{
						uid: O.orders,
						intervalMs: 100,
						available: O.daytime,
						type: "sequence",
						outcome: [
							order,
						],
					},
				],
			},
			{
				uid: O.tool,
				ui: "production",
			},
		],
		spaces: [
			{
				uid: O.home,
				width: 5,
				height,
				board: board.home ?? defaultBoard,
			},
			{
				uid: O.remote,
				width: 5,
				height,
				board: board.remote ?? [],
			},
		],
		start: {
			timeOfDayMs: 43_200_000,
			currentSpaceUid: O.home,
			initialSpaceUids: [
				O.home,
			],
		},
	});
};

/**
 * Starts the default Board. With `outcome`, the water's Interval becomes the zero-time Line
 * `waterLine` emitting it.
 */
export const setupFx = Effect.fn(function* (
	config: ReturnType<typeof configFn>,
	outcome?: z.infer<typeof OutcomeSchema>[],
) {
	if (outcome !== undefined) {
		config.items[O.water].interval = undefined;
		config.items[O.water].production = {
			lines: [
				{
					uid: O.waterLine,
					title: "Order",
					input: [],
					runtimeMs: 0,
					ui: "default",
					outcome: {
						type: "sequence",
						outcome,
					},
				},
			],
		};
	}
	const prepared = prepareGameConfigFn(config);
	const engine = yield* createStartedEngineFixtureFx({
		config: prepared,
	});
	const initial = engine.readCheckpointFn();
	const source = initial.state.items.find(({ itemUid }) => itemUid === O.water),
		ticket = initial.state.items.find(({ itemUid }) => itemUid === O.tool);
	const near = initial.state.items.find(
			({ itemUid, location }) => itemUid === O.forge && location.position.x === 1,
		),
		far = initial.state.items.find(
			({ itemUid, location }) => itemUid === O.forge && location.position.x === 2,
		);
	if (source === undefined || ticket === undefined || near === undefined || far === undefined)
		throw new Error("Order fixture lost its roles.");
	return {
		engine,
		initial,
		source,
		ticket,
		near,
		far,
		prepared,
		startFn: (ownerItemId: number, uid: number) =>
			engine.resultFn(engine.startLineFn(ownerItemId, uid)),
	};
});
