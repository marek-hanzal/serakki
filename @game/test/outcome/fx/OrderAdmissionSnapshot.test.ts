// long-file: 380 lines; one Order admission-snapshot owner: material siblings, nested Self namespace and sibling Atmosphere gates share the Order fixture; the formatter expands the authored literals.
import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import type { z } from "zod";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import {
	configFn,
	order,
	productionUid,
	OrderTestUids as U,
	setupFx,
} from "./OrderOutcome.test/fixture";

const L = {
	gate: 211,
	gateGroup: 212,
	warm: 213,
	sibling: 9101,
} as const;
/** Gates every forge recipe on `root` and adds the zero-time sibling Line emitting `outcome`. */
const gateForgeFn = (
	config: ReturnType<typeof configFn>,
	root: z.infer<typeof ConditionSchema>["root"],
	outcome: z.infer<typeof OutcomeSchema>[],
) => {
	const forge = config.items[U.forge];
	config.items[U.water].interval = undefined;
	forge.conditions.push({
		uid: L.gate,
		title: "Gate",
		root,
	});
	const lines = forge.production?.lines ?? [];
	for (const line of lines) line.available = L.gate;
	lines.push({
		uid: L.sibling,
		title: "Sibling",
		runtimeMs: 0,
		input: [],
		ui: "default",
		outcome: {
			type: "sequence",
			outcome,
		},
	});
	return config;
};
const coinsAtLeastFive = {
	type: "counter",
	counterUid: U.coins,
	min: 5,
	minInclusive: true,
	maxInclusive: true,
	not: false,
} satisfies z.infer<typeof ConditionSchema>["root"];

it.effect(
	"pins target Conditions while material admission reads siblings, and keeps nested Self's actual namespace and physical origin",
	() =>
		Effect.gen(function* () {
			for (const quantity of [
				2,
				1,
			]) {
				const fixture = yield* setupFx(
					gateForgeFn(
						configFn({
							material: true,
						}),
						coinsAtLeastFive,
						[
							{
								type: "counter",
								counterUid: U.coins,
								delta: -2,
							},
							{
								type: "item",
								subject: "item",
								itemUid: U.water,
								quantity: {
									min: quantity,
									max: quantity,
								},
								placement: "drop",
							},
							{
								type: "order",
								target: {
									type: "self",
								},
								productionUid,
							},
						],
					),
				);
				const owner = fixture.near;
				fixture.startFn(owner.id, L.sibling);
				fixture.engine.resultFn(fixture.engine.advanceFn());
				const after = fixture.engine.readCheckpointFn();
				if (quantity === 2) {
					expect(after.state.jobs).toMatchObject([
						{
							ownerItemId: owner.id,
							productionUid,
							remainingMs: 500,
						},
					]);
					expect(
						after.state.items.find(({ id }) => id === owner.id)?.counters?.[U.coins]
							?.value,
					).toBe(3);
					expect(after.state.items.some(({ itemUid }) => itemUid === U.water)).toBe(
						false,
					);
				} else {
					expect(after.state.items).toEqual(fixture.initial.state.items);
					expect(after.state.jobs).toMatchObject([
						{
							ownerItemId: owner.id,
							productionUid: L.sibling,
							remainingMs: 0,
						},
					]);
				}
			}
			// Earlier outer facts keep Counter0/home; the nested contact observes Self5 on the new remote Board.
			const nested = gateForgeFn(
				configFn({
					board: {
						home: [
							{
								itemUid: U.forge,
								x: 1,
								y: 0,
							},
							{
								itemUid: U.tool,
								x: 2,
								y: 0,
							},
						],
						remote: [
							{
								itemUid: U.water,
								x: 3,
								y: 0,
							},
						],
					},
				}),
				{
					type: "group",
					uid: L.gateGroup,
					title: "Remote Self",
					operator: "and",
					not: false,
					children: [
						coinsAtLeastFive,
						{
							type: "in-space",
							spaceUid: U.remote,
							not: false,
						},
					],
				},
				[
					{
						type: "counter",
						counterUid: U.coins,
						delta: 5,
					},
					{
						type: "move",
						target: {
							type: "item",
							itemUid: U.tool,
						},
					},
					{
						type: "move",
						target: {
							type: "item",
							itemUid: U.water,
						},
					},
				],
			);
			nested.items[U.forge].interactions = [
				{
					uid: 901,
					on: "apply",
					selector: {
						type: "item",
						itemUid: U.water,
					},
					dragged: {
						type: "sequence",
						outcome: [
							{
								type: "order",
								target: {
									type: "self",
								},
								productionUid,
							},
						],
					},
				},
			];
			nested.items[U.tool].interactions = [
				{
					uid: 902,
					on: "receive",
					selector: {
						type: "any",
					},
					dragged: {
						type: "sequence",
						outcome: [
							{
								type: "item",
								subject: "self",
								placement: "drop",
								destination: {
									type: "space",
									spaceUid: U.remote,
								},
							},
						],
					},
				},
			];
			const prepared = prepareGameConfigFn(nested);
			const boot = yield* createEngineFixtureFx({
				config: prepared,
			});
			boot.resultFn(
				boot.commandFn({
					op: "game.start",
					payload: {},
				}),
			);
			const born = boot.readCheckpointFn(),
				actor = born.state.items.find(({ itemUid }) => itemUid === U.forge);
			if (actor === undefined) throw new Error("Nested Order fixture lost its actor.");
			const engine = yield* createEngineFixtureFx({
				config: prepared,
				initial: {
					kind: "restore",
					checkpoint: {
						...born,
						state: {
							...born.state,
							items: born.state.items.map((item) =>
								item.id === actor.id
									? {
											...item,
											counters: {
												[U.coins]: {
													min: 0,
													value: 0,
												},
											},
										}
									: item,
							),
						},
					},
				},
			});
			engine.resultFn(engine.startLineFn(actor.id, L.sibling));
			engine.resultFn(engine.advanceFn());
			const after = engine.readCheckpointFn();
			expect(after.state.jobs).toMatchObject([
				{
					ownerItemId: actor.id,
					productionUid,
					remainingMs: 500,
				},
			]);
			const target = after.state.spaces.find(
				({ ownerId, creatingDef }) => ownerId === 0 && creatingDef === U.remote,
			);
			if (target === undefined)
				throw new Error("Nested Order did not initialize its destination.");
			expect(after.state.items.find(({ id }) => id === actor.id)).toMatchObject({
				location: {
					space: target.id,
				},
				counters: {
					[U.coins]: {
						value: 5,
					},
				},
			});
		}),
);
it.effect.each([
	{
		gate: "available",
		atmosphereUid: undefined,
		starts: true,
	},
	{
		gate: "runWhile",
		atmosphereUid: L.warm,
		starts: false,
	},
] as const)(
	"pins Order $gate before a sibling Atmosphere change",
	({ gate, atmosphereUid, starts }) =>
		Effect.gen(function* () {
			const config = configFn();
			config.items[U.water].interval = undefined;
			config.atmospheres.push({
				uid: L.warm,
				title: "Warm",
				lighting: {
					shadowCapacity: 1,
					phases: [],
				},
			});
			config.items[U.forge].conditions.push({
				uid: L.gate,
				title: "Start Atmosphere",
				root: {
					type: "atmosphere-phase",
					space: {
						type: "origin",
					},
					atmosphereUid: atmosphereUid ?? config.atmospheres[0].uid,
					not: false,
				},
			});
			const line = config.items[U.forge].production?.lines.find(
				({ uid }) => uid === productionUid,
			);
			if (line === undefined) throw new Error("Order Atmosphere fixture lost its recipe.");
			line[gate] = L.gate;
			const fixture = yield* setupFx(config, [
				{
					type: "atmosphere",
					atmosphereUid: L.warm,
					durationMs: 0,
				},
				order,
			]);
			const { engine, initial: before, source, near } = fixture;
			fixture.startFn(source.id, U.waterLine);
			const reply = engine.advanceFn();
			engine.resultFn(reply);
			const after = engine.readCheckpointFn();
			if (starts) {
				expect(after.state.jobs).toMatchObject([
					{
						ownerItemId: near.id,
						productionUid,
						remainingMs: 500,
					},
				]);
				expect(
					after.state.atmosphereBySpace?.[before.state.currentSpace]?.atmosphereUid,
				).toBe(L.warm);
			} else {
				expect(after.state.jobs).toMatchObject([
					{
						ownerItemId: source.id,
						productionUid: U.waterLine,
						remainingMs: 0,
					},
				]);
				expect(after.state.atmosphereBySpace).toEqual(before.state.atmosphereBySpace);
				expect(reply.events).toEqual([]);
			}
		}),
);
