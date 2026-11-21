// long-file: 288 lines; one atomic Move attempt contract: routing scope, blocking, selector re-evaluation and rollback share one Interval fixture.
import type { z } from "zod";
import { Effect } from "effect";
import { describe, expect, it } from "@effect/vitest";
import { timeConditions } from "~test/condition/support/timeConditions";
import {
	InteractionTestUids as U,
	createInteractionTestConfig,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { createDropFixtureFx } from "~test/item-interaction/support/dropItemFixture";
const move = {
	type: "move",
	target: {
		type: "item",
		itemUid: U.target,
	},
} as const;
const locationFn = (space: number, x: number) => ({
	space,
	position: {
		x,
		y: 0,
	},
});
const configFn = (
	width: number,
	outcome: z.infer<typeof OutcomeSchema>[] = [
		move,
	],
) =>
	createInteractionTestConfig({
		board: {
			width,
			height: 1,
		},
		items: [
			{
				uid: U.source,
				interval: [
					{
						uid: 604,
						intervalMs: 100,
						type: "sequence",
						outcome,
					},
				],
			},
		],
	});
describe("C++ Move Outcome routing and atomic attempts", () => {
	it.effect(
		"approaches another instance of its own definition only within its exact current Space",
		() =>
			Effect.gen(function* () {
				const config = configFn(6, [
					{
						...move,
						target: {
							type: "item",
							itemUid: U.source,
						},
					},
				]);
				config.start.initialSpaceUids = [
					U.home,
					U.remote,
				];
				const fixture = yield* createDropFixtureFx(config),
					mover = fixture.spawnFn(U.source, 0);
				fixture.spawnFn(U.source, 5);
				const remote = fixture
					.readCheckpointFn()
					.state.spaces.find(({ creatingDef }) => creatingDef === U.remote)!;
				const twin = fixture.spawnFn(U.source, 1, 0, remote.id);
				fixture.resultFn(fixture.advanceFn());
				const state = fixture.readCheckpointFn().state;
				expect(state.items.find(({ id }) => id === mover.id)?.location).toEqual(
					locationFn(mover.location.space, 1),
				);
				expect(state.items.find(({ id }) => id === twin.id)?.location).toEqual(
					twin.location,
				);
			}),
	);
	it.effect(
		"blocks on a real Board occupant until complete Production consumption frees its cell",
		() =>
			Effect.gen(function* () {
				const config = configFn(3);
				config.items[U.target].production = {
					lines: [
						{
							uid: 603,
							title: "Consume fuel",
							ui: "default",
							runtimeMs: 100,
							input: [
								{
									type: "materials",
									quantity: 1,
									query: {
										selector: {
											type: "item",
											itemUid: U.output,
										},
										distance: "close",
									},
								},
							],
							outcome: {
								type: "sequence",
								outcome: [],
							},
						},
					],
				};
				const fixture = yield* createDropFixtureFx(config),
					mover = fixture.spawnFn(U.source, 0),
					goal = fixture.spawnFn(U.target, 2),
					fuel = fixture.spawnFn(U.output, 1);
				const blocked = fixture.advanceFn();
				fixture.resultFn(blocked);
				expect(blocked.events).toEqual([]);
				expect(
					fixture.readCheckpointFn().state.items.find(({ id }) => id === mover.id)
						?.location,
				).toEqual(mover.location);
				fixture.resultFn(fixture.startLineFn(goal.id, 603));
				fixture.resultFn(fixture.advanceFn());
				const state = fixture.readCheckpointFn().state;
				expect(state.items.some(({ id }) => id === fuel.id)).toBe(false);
				expect(state.jobs).toEqual([]);
				expect(state.items.find(({ id }) => id === mover.id)?.location).toEqual(
					locationFn(mover.location.space, 1),
				);
			}),
	);
	it.effect(
		"uses the current Move selector on every invocation without retaining a destination",
		() =>
			Effect.gen(function* () {
				const config = configFn(6, [
					{
						...move,
						available: 8001,
					},
					{
						type: "move",
						target: {
							type: "any",
						},
						available: 8003,
					},
				]);
				config.items[U.source].conditions = timeConditions({
					daytime: 8001,
					daytimeRuleSet: 8002,
					nighttime: 8003,
					nighttimeRuleSet: 8004,
				}).conditions;
				const fixture = yield* createDropFixtureFx(config),
					mover = fixture.spawnFn(U.source, 0);
				fixture.spawnFn(U.target, 5);
				fixture.resultFn(fixture.advanceFn());
				expect(
					fixture.readCheckpointFn().state.items.find(({ id }) => id === mover.id)
						?.location,
				).toEqual(locationFn(mover.location.space, 1));
				fixture.spawnFn(U.output, 0);
				fixture.resultFn(
					fixture.commandFn({
						op: "cheat.setWorldTime",
						payload: {
							timeOfDayMs: 0,
						},
					}),
				);
				const before = fixture.readCheckpointFn();
				const blocked = fixture.advanceFn();
				fixture.resultFn(blocked);
				expect(blocked.events).toEqual([]);
				expect(
					fixture.readCheckpointFn().state.items.map(({ id, revision, location }) => ({
						id,
						revision,
						location,
					})),
				).toEqual(
					before.state.items.map(({ id, revision, location }) => ({
						id,
						revision,
						location,
					})),
				);
				fixture.resultFn(
					fixture.commandFn({
						op: "cheat.setWorldTime",
						payload: {
							timeOfDayMs: 43_200_000,
						},
					}),
				);
				fixture.resultFn(fixture.advanceFn());
				expect(
					fixture.readCheckpointFn().state.items.find(({ id }) => id === mover.id)
						?.location,
				).toEqual(locationFn(mover.location.space, 2));
			}),
	);
	it.effect.each([
		{
			targetX: 1,
			outcome: [
				move,
			],
		},
		{
			targetX: 2,
			outcome: [
				move,
				{
					type: "item",
					subject: "item",
					placement: "drop",
					itemUid: U.output,
					quantity: {
						min: 5,
						max: 5,
					},
				},
			],
		},
		{
			targetX: 2,
			outcome: [
				move,
				move,
			],
		},
	] as const)(
		"rolls back the complete attempt when Move or a later sibling blocks (%#)",
		(scenario) =>
			Effect.gen(function* () {
				const fixture = yield* createDropFixtureFx(
						configFn(scenario.targetX + 1, [
							...scenario.outcome,
						]),
					),
					mover = fixture.spawnFn(U.source, 0);
				fixture.spawnFn(U.target, scenario.targetX);
				const before = fixture.readCheckpointFn();
				const reply = fixture.advanceFn();
				fixture.resultFn(reply);
				const after = fixture.readCheckpointFn();
				expect(reply.events).toEqual([]);
				expect(after.state.items).toEqual(before.state.items);
				expect(after.random).toEqual(before.random);
				expect(after.state.items.find(({ id }) => id === mover.id)?.location).toEqual(
					mover.location,
				);
				expect(after.state.items.some(({ itemUid }) => itemUid === U.output)).toBe(false);
			}),
	);
	it.effect("blocks a held Self before movement and prevents later sibling effects", () =>
		Effect.gen(function* () {
			const fixture = yield* createDropFixtureFx(
					configFn(3, [
						move,
						{
							type: "remove",
						},
					]),
				),
				source = fixture.spawnFn(U.source, 0);
			fixture.spawnFn(U.target, 2);
			fixture.holdFn(source);
			const before = fixture.readCheckpointFn();
			const reply = fixture.advanceFn();
			fixture.resultFn(reply);
			const after = fixture.readCheckpointFn();
			expect(reply.events).toEqual([]);
			expect(after.state.items).toEqual(before.state.items);
			expect(after.random).toEqual(before.random);
			expect(after.identityCursor).toBe(before.identityCursor);
		}),
	);
});
