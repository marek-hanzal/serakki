// long-file: 296 lines; one Move-contact owner: the free close cell, directional contact and a replaced receiver share one ring-blocked Board; the formatter expands the authored literals.
import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import { createStartedEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { createTestConfigFn } from "~test/game-config/support/createTestConfigFn";
import { tableFn, eventsFn } from "~test/outcome/fx/OutcomeSettlement.test/fixture";

const U = {
	source: 11,
	target: 12,
	result: 13,
	blocker: 17,
	home: 101,
	room7: 103,
	line: 7001,
	rule: 601,
	portal: 602,
} as const;
const move = {
	type: "move" as const,
};
const locationFn = (x: number, y: number, space: number) => ({
	space,
	position: {
		x,
		y,
	},
});
/** Blockers fill every close cell of the mover at (1,1) except (2,1). */
const ring = [
	0,
	1,
	2,
]
	.flatMap((x) =>
		[
			0,
			1,
			2,
		].map((y) => ({
			itemUid: U.blocker,
			x,
			y,
		})),
	)
	.filter(({ x, y }) => y !== 1 || x === 0);
const replaceTargetRule = {
	uid: U.rule,
	on: "apply",
	selector: {
		type: "item",
		itemUid: U.target,
	},
	dragged: tableFn([
		{
			type: "remove",
		},
	]),
	receiver: tableFn([
		{
			type: "replace",
			itemUid: U.result,
		},
	]),
} satisfies InteractionSchema.Type;

const runFx = Effect.fn(function* ({
	size,
	board,
	moves = 1,
	interactions = {},
}: {
	readonly size: number;
	readonly board: readonly {
		readonly itemUid: number;
		readonly x: number;
		readonly y: number;
	}[];
	readonly moves?: number;
	readonly interactions?: Partial<Record<number, createTestConfigFn.Item["interactions"]>>;
}) {
	const engine = yield* createStartedEngineFixtureFx({
		config: prepareGameConfigFn(
			createTestConfigFn({
				items: [
					{
						uid: U.source,
						interactions: interactions[U.source],
						production: {
							lines: [
								{
									uid: U.line,
									title: "Move",
									runtimeMs: 0,
									input: [],
									ui: "default",
									outcome: tableFn(
										Array.from(
											{
												length: moves,
											},
											() => move,
										),
									),
								},
							],
						},
					},
					...[
						U.target,
						U.result,
						U.blocker,
					].map((uid) => ({
						uid,
						interactions: interactions[uid],
					})),
				],
				spaces: [
					U.home,
					U.room7,
				].map((uid) => ({
					uid,
					width: size,
					height: size,
					board:
						uid === U.home
							? [
									{
										itemUid: U.source,
										x: 1,
										y: 1,
									},
									...ring,
									...board,
								]
							: [],
				})),
				start: {
					timeOfDayMs: 43_200_000,
					currentSpaceUid: U.home,
					initialSpaceUids: [
						U.home,
					],
				},
			}),
		),
	});
	const before = engine.readCheckpointFn();
	const source = before.state.items.find(({ itemUid }) => itemUid === U.source);
	const target = before.state.items.find(({ itemUid }) => itemUid === U.target);
	if (source === undefined) throw new Error("Move fixture has no source.");
	engine.resultFn(engine.startLineFn(source.id, U.line));
	const reply = engine.advanceFn();
	engine.resultFn(reply);
	return {
		source,
		target,
		after: engine.readCheckpointFn(),
		events: eventsFn(reply.events),
	};
});

it.effect("moves the same runtime identity to the only legal close cell", () =>
	Effect.gen(function* () {
		const result = yield* runFx({
			size: 5,
			board: [
				{
					itemUid: U.blocker,
					x: 4,
					y: 4,
				},
			],
		});
		const space = result.source.location.space;
		expect(
			result.after.state.items.find(({ id }) => id === result.source.id)?.location,
		).toEqual(locationFn(2, 1, space));
		for (const type of [
			"item:moved",
			"item:placed",
		])
			expect(result.events).toContainEqual(
				expect.objectContaining({
					type,
					itemId: result.source.id,
					previousLocation: locationFn(1, 1, space),
					location: locationFn(2, 1, space),
				}),
			);
	}),
);

it.effect(
	"interacts with an eligible occupied cell through the standard directional interaction",
	() =>
		Effect.gen(function* () {
			const result = yield* runFx({
				size: 3,
				board: [
					{
						itemUid: U.target,
						x: 2,
						y: 1,
					},
				],
				interactions: {
					[U.source]: [
						replaceTargetRule,
					],
				},
			});
			expect(result.target).toBeDefined();
			expect(
				result.after.state.items.some(
					({ id }) => id === result.source.id || id === result.target?.id,
				),
			).toBe(false);
			expect(
				result.after.state.items.find(({ itemUid }) => itemUid === U.result)?.location,
			).toEqual(locationFn(2, 1, result.source.location.space));
			expect(result.events).toContainEqual(
				expect.objectContaining({
					type: "item:interacted",
					sourceItemId: result.source.id,
					targetItemId: result.target?.id,
					via: "move",
				}),
			);
		}),
);

it.effect("requeries a replaced target's receiver rule for a later sibling Move", () =>
	Effect.gen(function* () {
		const result = yield* runFx({
			size: 3,
			moves: 2,
			board: [
				{
					itemUid: U.target,
					x: 2,
					y: 1,
				},
			],
			interactions: {
				[U.target]: [
					{
						uid: U.rule,
						on: "receive",
						selector: {
							type: "item",
							itemUid: U.source,
						},
						receiver: tableFn([
							{
								type: "replace",
								itemUid: U.result,
							},
						]),
					},
				],
				[U.result]: [
					{
						uid: U.portal,
						on: "receive",
						selector: {
							type: "any",
						},
						dragged: tableFn([
							{
								type: "item",
								subject: "self",
								placement: "drop",
								destination: {
									type: "space",
									spaceUid: U.room7,
								},
							},
						]),
					},
				],
			},
		});
		expect(result.events.filter(({ type }) => type === "item:interacted")).toHaveLength(2);
		const room = result.after.state.spaces.find(
			({ ownerId, creatingDef }) => ownerId === 0 && creatingDef === U.room7,
		);
		if (room === undefined)
			throw new Error("Replacement receiver did not initialize its target.");
		expect(
			result.after.state.items.find(({ id }) => id === result.source.id)?.location,
		).toEqual(locationFn(1, 1, room.id));
	}),
);
