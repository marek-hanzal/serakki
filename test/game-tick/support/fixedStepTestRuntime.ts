import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { timeConditions } from "~test/condition/support/timeConditions";
import { Effect } from "effect";

import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { removeRuntimeItemForTestFx } from "~test/item-interaction/support/removeRuntimeItemForTestFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { JobTestUids as U, createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { existsWhen } from "~test/production-job/support/lineTestRuntime";

export const FixedStepTestUids = {
	permit: 201,
	enabler: 202,
	dependent: 203,
	enablerLine: 301,
	dependentLine: 302,
	dependentEnabled: 5305,
} as const;
const F = FixedStepTestUids;
export const createFixedStepTestConfig = () => {
	const base = createJobTestConfig();
	const forge = base.items[U.forge];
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
					title: "enable gate",
					root: {
						type: "group" as const,
						operator: "and" as const,
						uid: firstUid + 5,
						title: "enable gate",
						children: [
							{
								...existsWhen(F.permit),
								not: false,
							},
						],
						not: false,
					},
				},
			],
		}) satisfies Pick<ItemSchema.Type, "conditions">;

	return GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			[F.permit]: {
				...base.items[U.tool],
				uid: F.permit,
				title: "Permit",
				description: "Enables the dependent producer.",

				...localLogicFn(5101),
			},
			[F.enabler]: {
				...forge,
				uid: F.enabler,
				title: "Enabler",
				description: "Produces the permit at the end of one step.",

				production: {
					lines: [
						{
							uid: F.enablerLine,
							title: "Enable",
							description: "Produce one permit.",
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
														subject: "item" as const,
														type: "item" as const,
														itemUid: F.permit,
														quantity: {
															min: 1,
															max: 1,
														},
														placement: "drop",
													},
												],
											},
										],
									},
								],
							},
							runtimeMs: 200,
							ui: "default",
						},
					],
				},

				...localLogicFn(5201),
			},
			[F.dependent]: {
				...forge,
				uid: F.dependent,
				title: "Dependent",
				description: "Runs only while the permit exists.",

				production: {
					lines: [
						{
							uid: F.dependentLine,
							title: "Depend",
							description: "Wait for the permit.",
							input: [],
							runWhile: F.dependentEnabled,
							outcome: {
								type: "sequence",
								outcome: [],
							},
							runtimeMs: 400,
							ui: "default",
						},
					],
				},

				...localLogicFn(5301),
			},
		},
	});
};

export const prepareFixedStepRuntimeFx = Effect.fn("prepareFixedStepRuntimeFx")(function* () {
	const enabler = yield* spawnItemFx({
		itemUid: F.enabler,
		spaceUid: U.home,
		position: {
			x: 0,
			y: 0,
		},
	});
	const dependent = yield* spawnItemFx({
		itemUid: F.dependent,
		spaceUid: U.home,
		position: {
			x: 1,
			y: 0,
		},
	});
	const permit = yield* spawnItemFx({
		itemUid: F.permit,
		spaceUid: U.home,
		position: {
			x: 2,
			y: 0,
		},
	});
	yield* startLineFx({
		ownerItemId: dependent.id,
		productionUid: F.dependentLine,
	});
	yield* startLineFx({
		ownerItemId: enabler.id,
		productionUid: F.enablerLine,
	});
	yield* removeRuntimeItemForTestFx({
		itemId: permit.id,
		revision: permit.revision,
	});
	return yield* readRuntimeFx();
});

export const summarizeFixedStepRuntimeFn = (runtime: RuntimeSchema.Type) => ({
	dependentRemainingMs: runtime.jobs.find(
		(job) =>
			job.ownerItemId === runtime.items.find((item) => item.item.uid === F.dependent)?.id,
	)?.remainingMs,
	enablerActive: runtime.jobs.some(
		(job) => job.ownerItemId === runtime.items.find((item) => item.item.uid === F.enabler)?.id,
	),
	permitQuantity: runtime.items.filter((item) => item.item.uid === F.permit).length,
});
