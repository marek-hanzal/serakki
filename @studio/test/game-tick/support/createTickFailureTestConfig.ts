import { timeConditions } from "~test/condition/support/timeConditions";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createJobTestConfig, JobTestUids as U } from "~test/production-job/support/jobTestConfig";

export const TickFailureTestUids = {
	completionOutput: 14,
} as const;

/** Creates one line whose outcome item can be removed after start to force a Tick failure. */
export const createTickFailureTestConfig = () => {
	const base = createJobTestConfig();
	const forge = base.items[U.forge]!;
	const line = forge.production!.lines[0];
	if (line === undefined) throw new Error("Expected producer line fixture.");

	return GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			[TickFailureTestUids.completionOutput]: {
				...base.items[U.tool]!,
				...timeConditions({
					daytime: 1031,
					daytimeRuleSet: 1032,
					nighttime: 1033,
					nighttimeRuleSet: 1034,
				}),
				uid: TickFailureTestUids.completionOutput,
				title: "Tick failure outcome",
				description: "Removed after start by the test.",
			},
			[U.forge]: {
				...forge,
				production: {
					lines: [
						{
							...line,
							input: [],
							runWhile: undefined,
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
														itemUid:
															TickFailureTestUids.completionOutput,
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
							uid: line.uid,
							runtimeMs: 200,
							ui: "default",
						},
					],
				},
			},
		},
	});
};
