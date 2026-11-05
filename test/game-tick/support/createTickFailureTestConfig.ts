import {
	constantConditions,
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";

/** Creates one line whose outcome item can be removed after start to force a Tick failure. */
export const createTickFailureTestConfig = () => {
	const base = createJobTestConfig(1);
	const forge = base.items.forge;
	const line = forge.lines[0];
	if (line === undefined) throw new Error("Expected producer line fixture.");

	return GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			completionOutput: {
				...constantConditions,
				...base.items.tool,
				uid: "completionOutput",
				title: "Tick failure outcome",
				description: "Removed after start by the test.",
			},
			forge: {
				...constantConditions,
				...forge,
				lines: [
					{
						...constantLineConditions,
						...line,
						input: [],
						outcome: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									...constantOutcomeConditions,
									roll: [
										{
											chance: 1,
											outcome: [
												{
													subject: "item" as const,
													type: "item" as const,
													itemUid: "completionOutput",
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
					},
				],
				production: {
					maxQueueSize: 1,
					lines: [
						{
							uid: line.uid,
							lineUid: line.uid,
							runtimeMs: 200,
							default: false,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
						},
					],
				},
			},
		},
	});
};
