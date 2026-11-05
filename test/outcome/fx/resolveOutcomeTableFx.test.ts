import type { ConditionalOutcomeSchema } from "~/outcome/schema/ConditionalOutcomeSchema";
import type { QuantitySchema } from "~/item-definition/schema/QuantitySchema";
import { constantConditions } from "~test/condition/support/constantConditions";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { constantOutcomeConditions } from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { makeFixedRandomFx } from "~test/support/makeFixedRandomFx";
import { match } from "ts-pattern";
import type { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import { Effect, Random } from "effect";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import type { ItemOutcomeSchema as OutcomeSchema } from "~/outcome/schema/ItemOutcomeSchema";
import type { OutcomeSchema as AnyOutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { RollSchema } from "~/outcome/schema/RollSchema";
import type { OutcomeSetSchema } from "~/outcome/schema/OutcomeSetSchema";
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
		...constantConditions.conditions,
		{
			uid: "condition:permit",
			title: "Permit nearby",
			ruleSets: [
				{
					uid: "ruleset:permit",
					title: "Permit nearby",
					rules: [
						{
							...missingPermitWhen,
							not: false,
						},
					],
					not: false,
				},
			],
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
				type: "off",
				maxBrightness: 0.9,
				shadowCapacity: 1,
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
		board: {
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
			...constantConditions,
			uid: "permit",
			title: "Permit",
			progress: "default",
			artwork: {
				scale: 0.8,
				materialUid: "artwork:source",
			},
			lines: [],
		},
		source: {
			ui: "simple-production",
			trigger: "open",
			...constantConditions,
			uid: "source",
			progress: "default",
			title: "Source",
			description: "An table origin.",
			artwork: {
				scale: 0.8,
				materialUid: "artwork:source",
			},
			lines: [],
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
	enable = constantOutcomeConditions.enable,
	disable = constantOutcomeConditions.disable,
}: {
	itemId: string;
	placement?: OutcomeSchema.Type["placement"];
	quantity?: QuantitySchema.Type;
	enable?: string;
	disable?: string;
}): Extract<
	ConditionalOutcomeSchema.Type,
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
		enable,
		disable,
	};
};

const guaranteedRoll = (
	first: AnyOutcomeSchema.Type,
	...outcome: AnyOutcomeSchema.Type[]
): RollSchema.Type => {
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
}): RollSchema.Type => {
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
	enable = constantOutcomeConditions.enable,
	disable = constantOutcomeConditions.disable,
}: {
	roll: RollSchema.Type;
	weight?: number;
	enable?: string;
	disable?: string;
}): Extract<
	OutcomeSetSchema.Type,
	{
		type: "roll";
	}
> => {
	return {
		type: "roll",
		weight: weight ?? 1,
		enable,
		disable,
		roll: [
			roll,
		],
	};
};

describe("resolveOutcomeTableFx", () => {
	it("selects one roll set and resolves every selected outcome in authored order", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const origin = yield* createOriginFx();

				return yield* resolveOutcomeTableFx({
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
							createRollSet({
								weight: 1,
								roll: guaranteedRoll(
									createDrop({
										itemId: "item:log",
										quantity: {
											min: 2,
											max: 2,
										},
									}),
									createDrop({
										itemId: "item:stone",
										placement: "random",
									}),
								),
							}),
						],
					},
				});
			}).pipe(
				Effect.provideServiceEffect(
					Random.Random,
					makeFixedRandomFx([
						0.75,
					]),
				),
				useGameFx({
					config,
				}),
			),
		);

		expect({
			outcome: result.roll.flatMap((roll) => roll.outcome),
		}).toEqual({
			outcome: [
				{
					type: "item",
					itemUid: "item:log",
					placement: "drop",
					quantity: 2,
				},
				{
					type: "item",
					itemUid: "item:stone",
					placement: "random",
					quantity: 1,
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
			enable: _enable,
			disable: _disable,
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
					enable: "condition:permit",
					disable: "condition:never",
				}),
				accepted,
				{
					type: "playlist",
					playlistUid: "blocked",
					enable: "condition:permit",
					disable: "condition:never",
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
						.returnType<OutcomeTableSchema.Type>()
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
									enable: set.enable,
									disable: set.disable,
									outcome: set.roll[0].outcome,
								},
							],
						}))
						.with("roll", () => ({
							type: "roll",
							enable: set.enable,
							disable: set.disable,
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
			outcome: result.roll.flatMap((roll) => roll.outcome),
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
		false,
		true,
	])("filters unavailable sets before selection (all blocked: %s)", (allBlocked) => {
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
								weight: 1,
								enable: allBlocked ? "condition:permit" : "condition:always",
								roll: guaranteedRoll(
									createDrop({
										itemId: "item:normal",
									}),
								),
							}),
							createRollSet({
								weight: 99,
								enable: "condition:permit",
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
				outcome: result.table.roll.flatMap((roll) => roll.outcome),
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
	});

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
				outcome: result.table.roll.flatMap((roll) => roll.outcome),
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
