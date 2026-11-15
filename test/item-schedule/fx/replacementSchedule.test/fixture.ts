import { timeConditions } from "~test/condition/support/timeConditions";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { Effect } from "effect";
import { expect } from "vitest";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { validateGameConfigFx } from "~/game-config-validation/fx/validateGameConfigFx";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import { assertRuntimeFx } from "~/game-runtime/fx/assertRuntimeFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";

export const ReplacementTestUids = {
	mover: 11,
	old: 12,
	new: 13,
	initial: 21,
	room7: 22,
	atmosphere: 31,
	hero: 41,
	move: 101,
	remove: 102,
	pulse: 103,
	interval: 111,
	phase: 112,
	oldInterval: 211,
	oldPhase: 212,
	moverInterval: 311,
	moverPhase: 312,
	apply: 401,
	receive: 402,
	pulses: 501,
} as const;
const U = ReplacementTestUids;
const itemFn = (uid: number, title: string, fields: Partial<ItemSchema.Type>) =>
	ItemSchema.parse({
		ui: "detail",
		trigger: "open",
		...timeConditions({
			daytime: 1000 + uid * 10,
			daytimeRuleSet: 1001 + uid * 10,
			nighttime: 1002 + uid * 10,
			nighttimeRuleSet: 1003 + uid * 10,
		}),
		uid,
		title,
		artwork: {
			scale: 0.8,
			materialUid: uid + 40,
		},
		...fields,
	});

export const removeLine = ProductionLineSchema.parse({
	runtimeMs: 0,
	uid: U.remove,
	title: "Remove",
	input: [],
	outcome: {
		type: "roll-set",
		sets: [
			{
				type: "roll",
				roll: [
					{
						chance: 1,
						outcome: [
							{
								type: "remove",
							},
						],
					},
				],
			},
		],
	},
});
export const pulseLine = ProductionLineSchema.parse({
	outcome: {
		type: "sequence",
		outcome: [
			{
				type: "counter",
				counterUid: U.pulses,
				delta: 1,
			},
		],
	},
	runtimeMs: 0,
	uid: U.pulse,
	title: "Pulse",
	input: [],
});

export const createConfigFn = (
	timer: Pick<ItemSchema.Type, "interval">,
	sameDefinition = false,
) => {
	const replacement = itemFn(sameDefinition ? U.old : U.new, sameDefinition ? "old" : "new", {
		counters: [
			{
				uid: U.pulses,
				min: 0,
				max: 100,
				initial: 0,
			},
		],
		...timer,
	});
	return GameConfigSchema.parse({
		groups: [],
		counters: [
			{
				uid: U.pulses,
				title: "Completed pulses",
			},
		],
		materials: [
			{
				uid: U.mover,
				title: "mover",
			},
			{
				uid: U.old,
				title: "old",
			},
			...(sameDefinition
				? []
				: [
						{
							uid: U.new,
							title: "new",
						},
					]),
		].map(({ uid, title }) => createTestMaterial(uid + 40, uid + 50, `art:${title}`)),
		atmospheres: [
			{
				lighting: {
					shadowCapacity: 1,
					phases: [],
				},
				uid: U.atmosphere,
				title: "Default",
			},
		],
		cursors: {},
		resources: {
			hero: U.hero,
		},
		meta: {
			id: "replacement-schedule",
			title: "Replacement schedule",
			defaultSpaceSize: {
				width: 2,
				height: 1,
			},
		},
		spaces: [
			{
				atmosphereUid: U.atmosphere,
				uid: U.initial,
				title: "Initial",
				width: 2,
				height: 1,
				board: [],
			},
			{
				uid: U.room7,
				title: "room-7",
				width: 2,
				height: 1,
				atmosphereUid: U.atmosphere,
				board: [],
			},
		],
		start: {
			time: 720,
			currentSpaceUid: U.initial,
			initialSpaceUids: [
				U.initial,
			],
		},
		items: {
			[U.mover]: itemFn(U.mover, "mover", {
				counters: [
					{
						uid: U.pulses,
						min: 0,
						max: 100,
						initial: 0,
					},
				],
				interactions: [
					{
						uid: U.apply,
						on: "apply" as const,
						selector: {
							type: "item",
							itemUid: U.old,
						},
						dragged: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									weight: 1,
									roll: [
										{
											chance: 1,
											outcome: [
												{
													type: "remove",
												},
											],
										},
									],
								},
							],
						},
						receiver: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									weight: 1,
									roll: [
										{
											chance: 1,
											outcome: [
												{
													type: "replace",
													itemUid: replacement.uid,
												},
											],
										},
									],
								},
							],
						},
					},
				],

				production: {
					lines: [
						{
							...ProductionLineSchema.parse({
								runtimeMs: 0,
								uid: U.move,
								title: "Move",
								input: [],
								outcome: OutcomePlanSchema.parse({
									type: "roll-set",
									sets: [
										{
											type: "roll",
											weight: 1,
											roll: [
												{
													chance: 1,
													outcome: [
														{
															type: "move",
														},
													],
												},
											],
										},
									],
								}),
							}),
							uid: U.move,
							runtimeMs: 100,
							ui: "default",
						},
					],
				},
			}),
			[U.old]: sameDefinition
				? replacement
				: itemFn(U.old, "old", {
						interval: [
							{
								uid: U.oldInterval,
								intervalMs: 10000,
								type: "sequence",
								outcome: [],
							},
							{
								uid: U.oldPhase,
								intervalMs: 10000,
								type: "sequence",
								outcome: [],
							},
						],
					}),
			...(sameDefinition
				? {}
				: {
						[U.new]: replacement,
					}),
		},
	});
};

export const readCheckedFx = Effect.gen(function* () {
	const transition = yield* (yield* CommittedTransitionsFx).read;
	yield* assertRuntimeFx({
		runtime: transition.runtime,
	});
	const store = yield* RuntimeStoreFx;
	const checkpoint = CheckpointSchema.parse(
		JSON.parse(JSON.stringify(yield* store.readCheckpoint)),
	);
	const restored = yield* fromStateFx({
		state: checkpoint.state,
	});
	expect({
		...checkpoint,
		state: fromRuntimeFn({
			runtime: restored,
		}),
	}).toEqual(checkpoint);
	expect(yield* store.readCheckpoint).toEqual(checkpoint);
	return transition;
});

export const setupFx = Effect.gen(function* () {
	const config = yield* GameConfigFx;
	const diagnostics = yield* validateGameConfigFx({
		config: serializeGameConfigFn(config),
		provenance: {
			items: {},
		},
	});
	expect(diagnostics.filter((entry) => entry.severity === "error")).toEqual([]);
	yield* spawnItemFx({
		itemUid: U.mover,
		spaceUid: U.initial,
		position: {
			x: 0,
			y: 0,
		},
	});
	yield* spawnItemFx({
		itemUid: U.old,
		spaceUid: U.initial,
		position: {
			x: 1,
			y: 0,
		},
	});
	return yield* readCheckedFx;
});
