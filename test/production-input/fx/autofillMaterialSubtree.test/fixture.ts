import { timeConditions } from "~test/condition/support/timeConditions";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import {
	inputRuntimeTestConfig,
	sourceLocation,
} from "~test/production-input/support/inputRuntimeTestConfig";

export const configFn = (mode: "reserve" | "consume") => {
	const workshop = inputRuntimeTestConfig.items.workshop;
	return GameConfigSchema.parse({
		...inputRuntimeTestConfig,
		items: {
			...inputRuntimeTestConfig.items,
			workshop: {
				...timeConditions,
				...workshop,
				production: {
					...workshop.production,
					lines: [
						{
							...workshop.production!.lines[0],
							default: true,
						},
						{
							...workshop.production!.lines[0],
							uid: "line:workshop:alternate",
							line: {
								...workshop.production!.lines[0].line,
								uid: "line:workshop:alternate",
							},
						},
					],
				},
				lines: [
					{
						...workshop.production!.lines[0].line,
					},
				],
			},
			recycler: {
				...timeConditions,
				...workshop,
				uid: "recycler",
				lines: [],
				production: {
					...workshop.production,
					lines: [
						{
							...workshop.production!.lines[0],
							uid: "recycle",
							line: {
								...workshop.production!.lines[0].line,
								uid: "recycle",
								input: [
									{
										type: "materials",
										mode,
										query: {
											distance: "far" as const,
											selector: {
												type: "item",
												itemUid: "workshop",
											},
										},
										quantity: 1,
									},
								],
							},
						},
					],
				},
			},
		},
	});
};

export const originFn = (): BoardLocationSchema.Type => sourceLocation(2);

export const stateFn = (origin: BoardLocationSchema.Type): StateSchema.Type => ({
	cheats: {
		enabled: false,
		everEnabled: false,
		speedUpGameplay: false,
	},
	time: 720,
	currentSpace: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	spaceUidByInstance: {
		[readSpaceInstanceIdFn({
			spaceUid: "home",
		})]: "home",
	},
	items: [
		{
			id: "receiver",
			itemUid: "recycler",
			location: sourceLocation(0),
		},
		{
			id: "source",
			itemUid: "workshop",
			location: origin,
		},
		{
			id: "water",
			itemUid: "water",
			location: {
				scope: "input",
				ownerItemId: "source",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:workshop:build",
				}),
				inputIndex: 0,
			},
		},
	],
	jobs: [],
	jobQueue: [],
});
