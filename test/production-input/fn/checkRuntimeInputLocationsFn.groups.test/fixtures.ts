import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import {
	inputRuntimeTestConfig,
	workshopLocation,
} from "~test/production-input/support/inputRuntimeTestConfig";
import type { InputRuntimeItemSchema } from "~/game-runtime/schema/InputRuntimeItemSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

export const materialFn = (
	id: string,
	ownerItemId: string,
	lineUid: string,
	inputIndex = 0,
): InputRuntimeItemSchema.Type => ({
	id,
	revision: id,
	item: inputRuntimeTestConfig.items.water!,
	location: {
		scope: "input",
		ownerItemId,
		executionUid: readLineExecutionUidFn({
			type: "production",
			uid: lineUid,
		}),
		inputIndex,
	},
});

export const groupedRuntimeFn = (): RuntimeSchema.Type => {
	const base = inputRuntimeTestConfig.items.workshop!;
	const baseLine = base.lines[0]!;
	const material = {
		...baseLine.input[0]!,
		quantity: {
			min: 1,
			max: 1,
		},
	};
	const firstOwner: RuntimeItemSchema.Type = {
		id: "a|b",
		revision: "first-owner",
		location: workshopLocation,
		item: {
			...base,
			lines: [
				{
					...baseLine,
					uid: "c",
					input: [
						material,
						material,
					],
				},
				{
					...baseLine,
					uid: "other",
					input: [
						material,
					],
				},
			],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "c",
						lineUid: "c",
						runtimeMs: 0,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
					{
						uid: "other",
						lineUid: "other",
						runtimeMs: 0,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
				],
			},
		},
	};
	const secondOwner: RuntimeItemSchema.Type = {
		...firstOwner,
		id: "a",
		revision: "second-owner",
		item: {
			...base,
			lines: [
				{
					...baseLine,
					uid: "b|c",
					input: [
						material,
					],
				},
			],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "b|c",
						lineUid: "b|c",
						runtimeMs: 0,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
				],
			},
		},
	};
	return {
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
		defaultProductionByOwnerItemId: {},
		items: [
			firstOwner,
			secondOwner,
			{
				...firstOwner,
				item: {
					...base,
					lines: [],
				},
			},
			materialFn("a:first", firstOwner.id, "c"),
			materialFn("b:first", secondOwner.id, "b|c"),
			materialFn("slot:first", firstOwner.id, "c", 1),
			materialFn("a:second", firstOwner.id, "c"),
			materialFn("b:second", secondOwner.id, "b|c"),
			materialFn("slot:second", firstOwner.id, "c", 1),
			materialFn("other", firstOwner.id, "other"),
		],
		jobs: [
			{
				id: "active",
				ownerItemId: firstOwner.id,
				lineUid: "c",
				executionUid: readLineExecutionUidFn({
					type: "production",
					uid: "c",
				}),
				durationMs: 1000,
				remainingMs: 500,
			},
		],
		jobQueue: [],
	};
};

export const validRuntimeFn = (count: number): RuntimeSchema.Type => {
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
		defaultProductionByOwnerItemId: {},
		items: [],
		jobs: [],
		jobQueue: [],
	};
	for (let index = 0; index < count; index++) {
		const ownerItemId = `owner:${index}`;
		runtime.items.push({
			id: ownerItemId,
			revision: ownerItemId,
			item: inputRuntimeTestConfig.items.workshop!,
			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: `batch-${Math.floor(index / 150)}`,
				}),
				position: {
					x: index % 15,
					y: Math.floor((index % 150) / 15),
				},
			},
		});
		runtime.items.push(materialFn(`material:${index}`, ownerItemId, "line:workshop:build"));
	}
	return runtime;
};
