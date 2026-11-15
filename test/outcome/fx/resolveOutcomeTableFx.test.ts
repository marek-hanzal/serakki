import type { QuantitySchema } from "~/item-definition/schema/QuantitySchema";
import { timeConditions } from "~test/condition/support/timeConditions";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { makeFixedRandomFx } from "~test/support/makeFixedRandomFx";
import { match } from "ts-pattern";
import { optimizeOutcomeTableFn } from "~/outcome/fn/optimizeOutcomeTableFn";
import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import { Effect, Random } from "effect";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import type { ItemOutcomeSchema as OutcomeSchema } from "~/outcome/schema/ItemOutcomeSchema";
import type { OutcomeSchema as AnyOutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { OutcomeRollSchema } from "~/outcome/schema/OutcomeRollSchema";
import type { WeightedOutcomeSchema } from "~/outcome/schema/WeightedOutcomeSchema";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";

const U = {
	source: 11,
	permit: 12,
	home: 21,
	atmosphere: 31,
	hero: 41,
	sourceMaterial: 51,
	sourceArtwork: 52,
	ignored: 101,
	log: 102,
	stone: 103,
	skipped: 104,
	ore: 105,
	accepted: 106,
	rejected: 107,
	normal: 108,
	blocked: 109,
	unselected: 110,
	selected: 111,
	permitCondition: 2001,
	permitGroup: 2002,
	missingCondition: 2003,
	blockedPlaylist: 3001,
} as const;

const missingPermitWhen = {
	type: "range" as const,
	min: 1,
	query: {
		distance: "far" as const,
		selector: {
			type: "item" as const,
			itemUid: U.permit,
		},
	},
};

const definitions = {
	uid: U.source,
	conditions: [
		...timeConditions({
			daytime: 1001,
			daytimeRuleSet: 1002,
			nighttime: 1003,
			nighttimeRuleSet: 1004,
		}).conditions,
		{
			uid: U.permitCondition,
			title: "Permit nearby",
			root: {
				type: "group" as const,
				operator: "and" as const,
				uid: U.permitGroup,
				title: "Permit nearby",
				children: [
					{
						...missingPermitWhen,
						not: false,
					},
				],
				not: false,
			},
		},
	],
} satisfies Pick<ItemSchema.Type, "uid" | "conditions">;

const config = GameConfigSchema.parse({
	groups: [],
	counters: [],
	materials: [
		createTestMaterial(U.sourceMaterial, U.sourceArtwork, "artwork:source"),
	],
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
		id: "game:table-test",
		title: "Output test",
		defaultSpaceSize: {
			width: 10,
			height: 10,
		},
	},
	start: {
		time: 720,
		currentSpaceUid: U.home,
		initialSpaceUids: [
			U.home,
		],
	},
	items: {
		[U.permit]: {
			ui: "detail",
			trigger: "open",
			...timeConditions({
				daytime: 1101,
				daytimeRuleSet: 1102,
				nighttime: 1103,
				nighttimeRuleSet: 1104,
			}),
			uid: U.permit,
			title: "Permit",
			artwork: {
				scale: 0.8,
				materialUid: U.sourceMaterial,
			},
		},
		[U.source]: {
			ui: "detail",
			trigger: "open",
			...definitions,
			title: "Source",
			description: "An table origin.",
			artwork: {
				scale: 0.8,
				materialUid: U.sourceMaterial,
			},
		},
	},
	spaces: [
		{
			uid: U.home,
			title: "home",
			width: 10,
			height: 10,
			atmosphereUid: U.atmosphere,
			board: [],
		},
	],
});

const createOriginFx = () =>
	spawnItemFx({
		itemUid: U.source,
		spaceUid: U.home,
		position: {
			x: 5,
			y: 5,
		},
	});

const createDrop = ({
	itemId,
	placement = "drop",
	quantity = {
		min: 1,
		max: 1,
	},
	available,
}: {
	itemId: number;
	placement?: OutcomeSchema.Type["placement"];
	quantity?: QuantitySchema.Type;
	available?: number;
}): Extract<
	AnyOutcomeSchema.Type,
	{
		type: "item";
	}
> => {
	return {
		type: "item",
		subject: "item",
		itemUid: itemId,
		placement,
		quantity,
		available,
	};
};

const guaranteedRoll = (
	first: AnyOutcomeSchema.Type,
	...outcome: AnyOutcomeSchema.Type[]
): OutcomeRollSchema.Type => {
	return {
		chance: 1,
		outcome: [
			first,
			...outcome,
		],
	};
};

const chanceRoll = ({
	chance,
	outcome,
}: {
	chance: number;
	outcome: OutcomeSchema.Type;
}): OutcomeRollSchema.Type => {
	return {
		chance,
		outcome: [
			outcome,
		],
	};
};

const createRollSet = ({
	roll,
	weight,
	available,
}: {
	roll: OutcomeRollSchema.Type;
	weight?: number;
	available?: number;
}): Extract<
	WeightedOutcomeSchema.Type,
	{
		type: "roll";
	}
> => {
	return {
		type: "roll",
		weight: weight ?? 1,
		available,

		roll: [
			roll,
		],
	};
};

describe("resolveOutcomeTableFx", () => {
	it("preserves Self admission precedence while rejected Move gates skip target resolution", () => {
		const operations = [
			{
				type: "remove",
				available: U.missingCondition,
			},
			{
				type: "replace",
				itemUid: U.source,
				available: U.missingCondition,
			},
			{
				type: "move",
				available: U.missingCondition,
			},
			{
				type: "move",
				available: U.permitCondition,
			},
		] satisfies AnyOutcomeSchema.Type[];
		const results = Effect.runSync(
			Effect.gen(function* () {
				const origin = yield* createOriginFx();
				return yield* Effect.forEach(operations, (operation) =>
					resolveOutcomeTableFx({
						definitions,
						origin: origin.location,
						outcome: {
							type: "sequence",
							outcome: [
								operation,
							],
						},
					}).pipe(Effect.result),
				);
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(results).toMatchObject([
			{
				_tag: "Failure",
				failure: {
					_tag: "OutcomeContextError",
					reason: "missing-self",
				},
			},
			{
				_tag: "Failure",
				failure: {
					_tag: "OutcomeContextError",
					reason: "missing-self",
				},
			},
			{
				_tag: "Failure",
				failure: {
					_tag: "ConditionEvaluationError",
					reason: "missing-condition",
				},
			},
			{
				_tag: "Success",
				success: {
					outcome: [],
				},
			},
		]);
	});

	it("selects one roll set and interleaves chance and quantity draws in authored order", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const origin = yield* createOriginFx();

				const resolved = yield* resolveOutcomeTableFx({
					definitions: definitions,
					ownerItemId: origin.id,
					origin: origin.location,
					outcome: {
						type: "roll-set",
						sets: [
							createRollSet({
								weight: 1,
								roll: guaranteedRoll(
									createDrop({
										itemId: U.ignored,
									}),
								),
							}),
							{
								type: "roll",
								weight: 1,
								roll: [
									{
										chance: 0.5,
										outcome: [
											createDrop({
												itemId: U.log,
												quantity: {
													min: 2,
													max: 4,
												},
											}),
											createDrop({
												itemId: U.stone,
												placement: "random",
											}),
										],
									},
									chanceRoll({
										chance: 0.5,
										outcome: createDrop({
											itemId: U.skipped,
											quantity: {
												min: 2,
												max: 4,
											},
										}),
									}),
									chanceRoll({
										chance: 0.5,
										outcome: createDrop({
											itemId: U.ore,
											quantity: {
												min: 2,
												max: 4,
											},
										}),
									}),
								],
							},
						],
					},
				});
				return {
					...resolved,
					nextRandom: yield* Random.next,
				};
			}).pipe(
				Effect.provideServiceEffect(
					Random.Random,
					makeFixedRandomFx([
						0.75,
						0.25,
						0.9,
						0.75,
						0.1,
						0.2,
						0.625,
					]),
				),
				useGameFx({
					config,
				}),
			),
		);

		expect({
			outcome: result.outcome,
			nextRandom: result.nextRandom,
		}).toEqual({
			nextRandom: 0.625,
			outcome: [
				{
					type: "item",
					itemUid: U.log,
					placement: "drop",
					quantity: 4,
				},
				{
					type: "item",
					itemUid: U.stone,
					placement: "random",
					quantity: 1,
				},
				{
					type: "item",
					itemUid: U.ore,
					placement: "drop",
					quantity: 2,
				},
			],
		});
	});

	it.each([
		"sequence",
		"weighted-sequence",
		"roll",
		"roll-set",
	] as const)("discards rejected drops without disturbing accepted siblings (%s)", (form) => {
		const {
			available: _enable,

			...accepted
		} = createDrop({
			itemId: U.accepted,
			placement: "random",
			quantity: {
				min: 2,
				max: 4,
			},
		});
		const set = createRollSet({
			roll: guaranteedRoll(
				createDrop({
					itemId: U.rejected,
					quantity: {
						min: 2,
						max: 4,
					},
					available: U.permitCondition,
				}),
				accepted,
				{
					type: "playlist",
					playlistUid: U.blockedPlaylist,
					available: U.permitCondition,
				},
			),
		});
		const result = Effect.runSync(
			Effect.gen(function* () {
				const origin = yield* createOriginFx();

				const resolved = yield* resolveOutcomeTableFx({
					definitions: definitions,
					ownerItemId: origin.id,
					origin: origin.location,
					outcome: match(form)
						.returnType<OutcomePlanSchema.Type>()
						.with("sequence", () => ({
							type: "sequence",
							outcome: set.roll[0].outcome,
						}))
						.with("weighted-sequence", () => ({
							type: "roll-set",
							sets: [
								{
									type: "sequence",
									weight: set.weight,
									available: set.available,

									outcome: set.roll[0].outcome,
								},
							],
						}))
						.with("roll", () => ({
							type: "roll",
							roll: set.roll,
						}))
						.with("roll-set", () => ({
							type: "roll-set",
							sets: [
								set,
							],
						}))
						.exhaustive(),
				});
				return {
					...resolved,
					nextRandom: yield* Random.next,
				};
			}).pipe(
				Effect.provideServiceEffect(
					Random.Random,
					makeFixedRandomFx([
						0.75,
						0.25,
					]),
				),
				useGameFx({
					config,
				}),
			),
		);

		expect({
			nextRandom: result.nextRandom,
			outcome: result.outcome,
		}).toEqual({
			nextRandom: 0.25,
			outcome: [
				{
					type: "item",
					itemUid: U.accepted,
					placement: "random",
					quantity: 4,
				},
			],
		});
	});

	it.each([
		[
			false,
			false,
		],
		[
			true,
			false,
		],
		[
			false,
			true,
		],
		[
			true,
			true,
		],
	])(
		"gates outcomes before using randomness (blocked: %s, optimized singleton: %s)",
		(allBlocked, optimizedSingleton) => {
			const result = Effect.runSync(
				Effect.gen(function* () {
					const origin = yield* createOriginFx();
					const table = yield* resolveOutcomeTableFx({
						definitions: definitions,
						ownerItemId: origin.id,
						origin: origin.location,
						outcome: optimizedSingleton
							? OutcomePlanSchema.parse(
									optimizeOutcomeTableFn({
										type: "roll-set",
										sets: [
											{
												type: "sequence",
												available: allBlocked ? U.permitCondition : 1001,
												weight: 5,
												outcome: [
													createDrop({
														itemId: U.normal,
													}),
												],
											},
										],
									}),
								)
							: {
									type: "roll-set",
									sets: [
										createRollSet({
											weight: 1,
											available: allBlocked ? U.permitCondition : 1001,
											roll: guaranteedRoll(
												createDrop({
													itemId: U.normal,
												}),
											),
										}),
										createRollSet({
											weight: 99,
											available: U.permitCondition,
											roll: chanceRoll({
												chance: 0.5,
												outcome: createDrop({
													itemId: U.blocked,
													quantity: {
														min: 1,
														max: 4,
													},
												}),
											}),
										}),
									],
								},
					});
					return {
						table,
						nextRandom: yield* Random.next,
					};
				}).pipe(
					Effect.provideServiceEffect(
						Random.Random,
						makeFixedRandomFx([
							0.99,
							0.25,
						]),
					),
					useGameFx({
						config,
					}),
				),
			);
			expect({
				table: {
					outcome: result.table.outcome,
				},
				nextRandom: result.nextRandom,
			}).toEqual({
				table: {
					outcome: allBlocked
						? []
						: [
								{
									type: "item",
									itemUid: U.normal,
									placement: "drop",
									quantity: 1,
								},
							],
				},
				nextRandom: 0.99,
			});
		},
	);

	it("does not evaluate unselected roll sets", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const origin = yield* createOriginFx();
				const table = yield* resolveOutcomeTableFx({
					definitions: definitions,
					ownerItemId: origin.id,
					origin: origin.location,
					outcome: {
						type: "roll-set",
						sets: [
							createRollSet({
								roll: chanceRoll({
									chance: 0.5,
									outcome: createDrop({
										itemId: U.unselected,
									}),
								}),
							}),
							createRollSet({
								roll: guaranteedRoll(
									createDrop({
										itemId: U.selected,
									}),
								),
							}),
						],
					},
				});
				const nextRandom = yield* Random.next;

				return {
					nextRandom,
					table,
				};
			}).pipe(
				Effect.provideServiceEffect(
					Random.Random,
					makeFixedRandomFx([
						0.75,
						0.25,
					]),
				),
				useGameFx({
					config,
				}),
			),
		);

		expect({
			table: {
				outcome: result.table.outcome,
			},
			nextRandom: result.nextRandom,
		}).toEqual({
			nextRandom: 0.25,
			table: {
				outcome: [
					{
						type: "item",
						itemUid: U.selected,
						placement: "drop",
						quantity: 1,
					},
				],
			},
		});
	});
});
