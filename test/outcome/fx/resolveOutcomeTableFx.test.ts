import type { QuantitySchema } from "~/item-definition/schema/QuantitySchema";
import { timeConditions } from "~test/condition/support/timeConditions";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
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

const missingPermitWhen = {
	type: "range" as const,
	min: 1,
	query: {
		distance: "far" as const,
		selector: {
			type: "item" as const,
			itemUid: "permit",
		},
	},
};

const definitions = {
	uid: "source",
	conditions: [
		...timeConditions.conditions,
		{
			uid: "condition:permit",
			title: "Permit nearby",
			root: {
				type: "group" as const,
				operator: "and" as const,
				uid: "ruleset:permit",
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
	materials: [
		"artwork:source",
	].map((uid) => createTestMaterial(uid, uid)),
	atmospheres: [
		{
			lighting: {
				shadowCapacity: 1,
				frames: [],
			},
			uid: "atmosphere:default",
			title: "Default",
		},
	],
	cursors: {},
	resources: {
		hero: "hero",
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
		currentSpaceUid: "home",
		initialSpaceUids: [
			"home",
		],
	},
	items: {
		permit: {
			ui: "simple-production",
			trigger: "open",
			...timeConditions,
			uid: "permit",
			title: "Permit",
			progress: "default",
			artwork: {
				scale: 0.8,
				materialUid: "artwork:source",
			},
		},
		source: {
			ui: "simple-production",
			trigger: "open",
			...timeConditions,
			uid: "source",
			progress: "default",
			title: "Source",
			description: "An table origin.",
			artwork: {
				scale: 0.8,
				materialUid: "artwork:source",
			},
		},
	},
	spaces: [
		{
			uid: "home",
			title: "home",
			width: 10,
			height: 10,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
	],
});

const createOriginFx = () => {
	return spawnItemFx({
		id: "origin",
		itemUid: "source",
		location: {
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			position: {
				x: 5,
				y: 5,
			},
		},
	});
};

const createDrop = ({
	itemId,
	placement = "drop",
	quantity = {
		min: 1,
		max: 1,
	},
	available,
}: {
	itemId: string;
	placement?: OutcomeSchema.Type["placement"];
	quantity?: QuantitySchema.Type;
	available?: string;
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
	available?: string;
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
				available: "condition:missing",
			},
			{
				type: "replace",
				itemUid: "source",
				available: "condition:missing",
			},
			{
				type: "move",
				available: "condition:missing",
			},
			{
				type: "move",
				available: "condition:permit",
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
					ownerItemId: "test-outcome-owner",
					origin: {
						scope: "board",
						space: readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
						position: origin.location.position,
					},
					outcome: {
						type: "roll-set",
						sets: [
							createRollSet({
								weight: 1,
								roll: guaranteedRoll(
									createDrop({
										itemId: "item:ignored",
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
												itemId: "item:log",
												quantity: {
													min: 2,
													max: 4,
												},
											}),
											createDrop({
												itemId: "item:stone",
												placement: "random",
											}),
										],
									},
									chanceRoll({
										chance: 0.5,
										outcome: createDrop({
											itemId: "item:skipped",
											quantity: {
												min: 2,
												max: 4,
											},
										}),
									}),
									chanceRoll({
										chance: 0.5,
										outcome: createDrop({
											itemId: "item:ore",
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
					itemUid: "item:log",
					placement: "drop",
					quantity: 4,
				},
				{
					type: "item",
					itemUid: "item:stone",
					placement: "random",
					quantity: 1,
				},
				{
					type: "item",
					itemUid: "item:ore",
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
			itemId: "item:accepted",
			placement: "random",
			quantity: {
				min: 2,
				max: 4,
			},
		});
		const set = createRollSet({
			roll: guaranteedRoll(
				createDrop({
					itemId: "item:rejected",
					quantity: {
						min: 2,
						max: 4,
					},
					available: "condition:permit",
				}),
				accepted,
				{
					type: "playlist",
					playlistUid: "blocked",
					available: "condition:permit",
				},
			),
		});
		const result = Effect.runSync(
			Effect.gen(function* () {
				const origin = yield* createOriginFx();

				const resolved = yield* resolveOutcomeTableFx({
					definitions: definitions,
					ownerItemId: "test-outcome-owner",
					origin: {
						scope: "board",
						space: readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
						position: origin.location.position,
					},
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
					itemUid: "item:accepted",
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
						ownerItemId: "test-outcome-owner",
						origin: {
							scope: "board",
							space: readSpaceInstanceIdFn({
								spaceUid: "home",
							}),
							position: origin.location.position,
						},
						outcome: optimizedSingleton
							? OutcomePlanSchema.parse(
									optimizeOutcomeTableFn({
										type: "roll-set",
										sets: [
											{
												type: "sequence",
												available: allBlocked
													? "condition:permit"
													: "condition:daytime",
												weight: 5,
												outcome: [
													createDrop({
														itemId: "item:normal",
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
											available: allBlocked
												? "condition:permit"
												: "condition:daytime",
											roll: guaranteedRoll(
												createDrop({
													itemId: "item:normal",
												}),
											),
										}),
										createRollSet({
											weight: 99,
											available: "condition:permit",
											roll: chanceRoll({
												chance: 0.5,
												outcome: createDrop({
													itemId: "item:blocked",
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
									itemUid: "item:normal",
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
					ownerItemId: "test-outcome-owner",
					origin: {
						scope: "board",
						space: readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
						position: origin.location.position,
					},
					outcome: {
						type: "roll-set",
						sets: [
							createRollSet({
								roll: chanceRoll({
									chance: 0.5,
									outcome: createDrop({
										itemId: "item:unselected",
									}),
								}),
							}),
							createRollSet({
								roll: guaranteedRoll(
									createDrop({
										itemId: "item:selected",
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
						itemUid: "item:selected",
						placement: "drop",
						quantity: 1,
					},
				],
			},
		});
	});
});
