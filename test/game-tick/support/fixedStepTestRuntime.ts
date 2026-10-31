import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import {
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";

import { startLineFx } from "~test/line-execution/support/startLineTestFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { removeRuntimeItemForTestFx } from "~test/item-interaction/support/removeRuntimeItemForTestFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createJobTestConfig } from "~test/line-execution/support/jobTestConfig";
import { existsWhen } from "~test/line-execution/support/lineTestRuntime";

export const createFixedStepTestConfig = () => {
	const base = createJobTestConfig();
	const forge = base.items.forge;
	return GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			permit: {
				...base.items.tool,
				uid: "permit",
				title: "Permit",
				description: "Enables the dependent producer.",
			},
			enabler: {
				...forge,
				uid: "enabler",
				title: "Enabler",
				description: "Produces the permit at the end of one step.",
				lines: [
					{
						...constantLineConditions,
						uid: "line:enabler:run",
						title: "Enable",
						description: "Produce one permit.",
						input: [],
						outcome: [
							{
								...constantOutcomeConditions,
								roll: [
									{
										type: "guaranteed",
										outcome: [
											{
												type: "item" as const,
												itemUid: "permit",
												quantity: {
													min: 1,
													max: 1,
												},
												placement: "drop",
												...constantOutcomeConditions,
											},
										],
									},
								],
							},
						],
					},
				],
				production: {
					maxQueueSize: 1,
					lines: [
						{
							uid: "line:enabler:run",
							lineUid: "line:enabler:run",
							runtimeMs: 200,
							default: false,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
						},
					],
				},
			},
			dependent: {
				...forge,
				uid: "dependent",
				title: "Dependent",
				description: "Runs only while the permit exists.",
				lines: [
					{
						...constantLineConditions,
						uid: "line:dependent:run",
						title: "Depend",
						description: "Wait for the permit.",
						input: [],
						enable: "condition:fixture:fixedStepTestRuntime:0:enable",
					},
				],
				production: {
					maxQueueSize: 1,
					lines: [
						{
							uid: "line:dependent:run",
							lineUid: "line:dependent:run",
							runtimeMs: 400,
							default: false,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
						},
					],
				},
			},
		},
		ruleSets: [
			...base.ruleSets,
			{
				uid: "ruleset:fixture:fixedStepTestRuntime:0:enable",
				title: "enable gate",
				rules: [
					{
						...existsWhen("permit"),
						not: false,
					},
				],
			},
		],
		conditions: [
			...base.conditions,
			{
				uid: "condition:fixture:fixedStepTestRuntime:0:enable",
				title: "enable gate",
				ruleSets: [
					{
						ruleSetUid: "ruleset:fixture:fixedStepTestRuntime:0:enable",
						not: false,
					},
				],
			},
		],
	});
};

export const prepareFixedStepRuntimeFx = Effect.fn("prepareFixedStepRuntimeFx")(function* () {
	const enabler = yield* spawnItemFx({
		id: "runtime:enabler",
		itemUid: "enabler",
		location: {
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			position: {
				x: 0,
				y: 0,
			},
		},
	});
	const dependent = yield* spawnItemFx({
		id: "runtime:dependent",
		itemUid: "dependent",
		location: {
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			position: {
				x: 1,
				y: 0,
			},
		},
	});
	const permit = yield* spawnItemFx({
		id: "runtime:permit:initial",
		itemUid: "permit",
		location: {
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			position: {
				x: 2,
				y: 0,
			},
		},
	});
	yield* startLineFx({
		ownerItemId: dependent.id,
		executionUid: readLineExecutionUidFn({
			type: "production",
			uid: "line:dependent:run",
		}),
	});
	yield* startLineFx({
		ownerItemId: enabler.id,
		executionUid: readLineExecutionUidFn({
			type: "production",
			uid: "line:enabler:run",
		}),
	});
	yield* removeRuntimeItemForTestFx({
		itemId: permit.id,
		revision: permit.revision,
	});
	return yield* readRuntimeFx();
});

export const summarizeFixedStepRuntimeFn = (runtime: RuntimeSchema.Type) => ({
	dependentRemainingMs: runtime.jobs.find((job) => job.ownerItemId === "runtime:dependent")
		?.remainingMs,
	enablerActive: runtime.jobs.some((job) => job.ownerItemId === "runtime:enabler"),
	permitQuantity: runtime.items.filter((item) => item.item.uid === "permit").length,
});
