import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createJobTestConfig, JobTestUids } from "~test/production-job/support/jobTestConfig";

export const MaterialSelectionUids = {
	work: 201,
	small: 202,
	observe: 701,
	nighttime: 1003,
} as const;

export const createConfigFn = (quantity: number) => {
	const base = createJobTestConfig(2_000);
	return GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			[JobTestUids.forge]: {
				...base.items[JobTestUids.forge],

				production: {
					lines: [
						{
							...base.items[JobTestUids.forge].production!.lines[0],
							input: [
								{
									type: "materials",
									quantity,
									query: {
										distance: "far",
										selector: {
											type: "item",
											itemUid: JobTestUids.water,
										},
									},
								},
							],
							uid: MaterialSelectionUids.work,
							runWhile: undefined,
							runtimeMs: 2000,
							ui: "default",
						},
						{
							uid: MaterialSelectionUids.small,
							title: "Small recipe",
							input: [
								{
									type: "materials",
									quantity: 1,
									query: {
										distance: "far",
										selector: {
											type: "item",
											itemUid: JobTestUids.water,
										},
									},
								},
							],
							outcome: {
								type: "sequence",
								outcome: [],
							},
							runtimeMs: 2000,
						},
					],
				},
			},
		},
	});
};
