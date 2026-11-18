import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { timeConditions } from "~test/condition/support/timeConditions";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import {
	TemporaryTestUids as U,
	createTemporaryLifetimeTestConfig,
} from "~test/item-schedule/fx/temporaryLifetime.test/createTemporaryLifetimeTestConfig";

export type OutputPath = "expiry" | "line";

const outcome = (itemId: number, conditionUid: number) => ({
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
							subject: "item" as const,
							type: "item" as const,
							itemUid: itemId,
							quantity: {
								min: 1,
								max: 1,
							},
							placement: "drop",
							available: conditionUid,
						},
					],
				},
			],
		},
	],
});

export const createConfig = (path: OutputPath, markerDuration = 500) => {
	const base = createTemporaryLifetimeTestConfig();
	const producer = base.items[U.producer];
	const line = producer.production!.lines[0];
	const localLogicFn = (firstUid: number) =>
		({
			conditions: [
				...timeConditions({
					daytime: firstUid,
					daytimeRuleSet: firstUid + 1,
					nighttime: firstUid + 2,
					nighttimeRuleSet: firstUid + 3,
				}).conditions,
				{
					uid: firstUid + 4,
					title: "Blocker present",
					root: {
						type: "group" as const,
						operator: "and" as const,
						uid: firstUid + 5,
						title: "Blocker present",
						children: [
							{
								type: "range",
								min: 1,
								not: false,
								query: {
									distance: "far",
									selector: {
										type: "item",
										itemUid: U.blocker,
									},
								},
							},
						],
						not: false,
					},
				},
			],
		}) satisfies Pick<ItemSchema.Type, "conditions">;

	const config = GameConfigSchema.parse({
		...base,

		spaces: [
			{
				atmosphereUid: U.atmosphere,
				uid: U.home,
				title: "Start",
				...base.meta.defaultSpaceSize,
				board: [],
			},
		],
		start: {
			time: 720,
			currentSpaceUid: U.home,
			initialSpaceUids: [
				U.home,
			],
		},
		items: {
			...base.items,
			[U.temporaryPlain]: {
				...base.items[U.temporaryPlain],
				interval: [
					{
						uid: U.plainPhase,
						intervalMs: markerDuration,
						...outcome(U.blocker, 1401),
					},
				],
				...localLogicFn(1401),
			},
			[U.temporaryOutput]: {
				...base.items[U.temporaryOutput],
				interval: [
					{
						uid: U.outputPhase,
						intervalMs: 600,
						...outcome(U.result, 1505),
					},
				],
				...localLogicFn(1501),
			},
			[U.producer]: {
				...producer,
				production: {
					...producer.production!,
					lines: [
						{
							...producer.production!.lines[0],
							...line,
							input: [],
							outcome:
								path === "line"
									? outcome(U.result, 1605)
									: {
											type: "sequence",
											outcome: [],
										},
							uid: producer.production!.lines[0].uid,
							runtimeMs: 600,
						},
					],
				},

				...localLogicFn(1601),
			},
		},
	});
	for (const item of [
		config.items[U.temporaryPlain],
		config.items[U.temporaryOutput],
	]) {
		for (const timer of item.interval ?? []) {
			if (timer.uid !== U.plainPhase && timer.uid !== U.outputPhase) continue;
			for (const set of readOutcomeSetsFn(timer))
				for (const roll of readOutcomeRollsFn(set))
					roll.outcome.unshift({
						type: "remove",
					});
		}
	}

	return config;
};
