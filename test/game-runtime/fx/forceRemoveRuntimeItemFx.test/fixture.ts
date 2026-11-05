import { timeConditions } from "~test/condition/support/timeConditions";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";

import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";

export const boardFn = (x: number) => ({
	scope: "board" as const,
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x,
		y: 0,
	},
});
export const fixtureFn = (width = 2) => {
	const base = createJobTestConfig();
	const config = GameConfigSchema.parse({
		...base,
		spaces: base.spaces.map((space) => ({
			...space,
			width,
			height: 1,
		})),
		meta: {
			...base.meta,
			board: {
				width,
				height: 1,
			},
		},
		items: {
			...base.items,
			forge: {
				...timeConditions,
				...base.items.forge,
				lines: [
					base.items.forge.production!.lines[0].line,
				],
				production: {
					...base.items.forge.production!,
					lines: [
						base.items.forge.production!.lines[0],
						{
							...base.items.forge.production!.lines[0],
							uid: "line:forge:stored-holder",
							line: {
								...base.items.forge.production!.lines[0].line,
								uid: "line:forge:stored-holder",
								title: "Stored holder",
								input: [
									{
										type: "materials",
										query: {
											distance: "far" as const,
											selector: {
												type: "item",
												itemUid: "holder",
											},
										},
										quantity: 1,
										mode: "consume",
									},
								],
							},
						},
						{
							...base.items.forge.production!.lines[0],
							uid: "line:forge:stored-water",
							line: {
								...base.items.forge.production!.lines[0].line,
								uid: "line:forge:stored-water",
								title: "Stored water",
								input: [
									{
										type: "materials",
										query: {
											distance: "far" as const,
											selector: {
												type: "item",
												itemUid: "water",
											},
										},
										quantity: 5,
										mode: "consume",
									},
								],
							},
						},
					],
				},
			},
			tool: {
				...timeConditions,
				...base.items.tool,
			},
			water: {
				...timeConditions,
				...base.items.water,
			},
			holder: {
				...timeConditions,
				...base.items.forge,
				uid: "holder",
				lines: base.items.forge.lines,
			},
		},
	});
	const itemFn = (
		id: string,
		itemId: string,
		location: RuntimeItemSchema.Type["location"],
	): RuntimeItemSchema.Type => ({
		id,
		item: config.items[itemId],
		location,
		revision: `revision:${id}`,
	});
	const owner = itemFn("owner", "forge", boardFn(0));
	const inputFn = (
		ownerItemId: string,
		inputIndex: number,
		lineUid = "line:forge:stored-holder",
	) => ({
		scope: "input" as const,
		ownerItemId,
		executionUid: readItemLineUseUidFn({
			type: "production",
			uid: lineUid,
		}),
		inputIndex,
	});
	const reserve = {
		...itemFn("reserve", "tool", {
			scope: "reserved",
			jobId: "job",
			inputIndex: 1,
		}),
	};
	const buffer = itemFn("buffer", "holder", inputFn(owner.id, 0));
	const child = itemFn("child", "water", inputFn(buffer.id, 0, "line:forge:run"));
	const consumed = itemFn("consumed", "water", {
		scope: "job",
		jobId: "job",
		inputIndex: 0,
	});
	const blocker = itemFn("blocker", "water", boardFn(1));
	const runtime: RuntimeSchema.Type = {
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
			owner,
			blocker,
			buffer,
			child,
			consumed,
			{
				...consumed,
				id: "consumed:2",
			},
			{
				...consumed,
				id: "consumed:3",
			},
			reserve,
		],
		jobs: [
			{
				id: "job",
				ownerItemId: owner.id,
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:forge:run",
				}),
				durationMs: 1000,
				remainingMs: 500,
			},
		],
		jobQueue: [
			{
				id: "queued",
				ownerItemId: owner.id,
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:forge:run",
				}),
			},
		],
		defaultProductionByOwnerItemId: {
			[owner.id]: "line:forge:run",
			[buffer.id]: "line:forge:run",
		},
	};
	return {
		config,
		runtime,
		owner,
		reserve,
		buffer,
		child,
		itemFn,
		inputFn,
	};
};
