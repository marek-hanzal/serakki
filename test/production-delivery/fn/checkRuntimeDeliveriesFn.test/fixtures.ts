import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import {
	inputRuntimeTestConfig,
	workshopLocation,
} from "~test/production-input/support/inputRuntimeTestConfig";
import type { DeliveryRuntimeItemSchema } from "~/game-runtime/schema/DeliveryRuntimeItemSchema";
import type { InputRuntimeItemSchema } from "~/game-runtime/schema/InputRuntimeItemSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { MaterialSchema } from "~/production-input/schema/MaterialSchema";
import type { LineInputDeliveryTargetSchema } from "~/production-delivery/schema/LineInputDeliveryTargetSchema";

export const targetFn = (
	ownerItemId = "owner",
	lineUid = "line",
	inputIndex = 0,
): LineInputDeliveryTargetSchema.Type => ({
	kind: "line-input",
	ownerItemId,
	executionUid: readLineExecutionUidFn({
		type: "production",
		uid: lineUid,
	}),
	inputIndex,
});

export const ownerFn = (id = "owner", lineUid = "line", max = 2): RuntimeItemSchema.Type => {
	const base = inputRuntimeTestConfig.items.workshop!;
	const line = base.lines[0]!;
	const material = MaterialSchema.parse(line.input[0]);
	return {
		id,
		revision: id,
		location: workshopLocation,
		item: {
			...base,
			lines: [
				{
					...line,
					uid: lineUid,
					input: [
						{
							...material,
							quantity: {
								min: 1,
								max,
							},
						},
						{
							...material,
							quantity: {
								min: 1,
								max,
							},
						},
					],
				},
			],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: lineUid,
						lineUid: lineUid,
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
};

export const deliveryFn = (id: string, target = targetFn()) =>
	({
		id,
		revision: id,
		item: inputRuntimeTestConfig.items.water!,
		location: {
			scope: "delivery",
			phase: "outbound",
			generation: 0,
			remainingDurationMs: 100,
			origin: workshopLocation,
			target,
		},
	}) satisfies DeliveryRuntimeItemSchema.Type;

export const storedFn = (id: string, target = targetFn()): InputRuntimeItemSchema.Type => ({
	id,
	revision: id,
	item: inputRuntimeTestConfig.items.water!,
	location: {
		scope: "input",
		ownerItemId: target.ownerItemId,
		executionUid: target.executionUid,
		inputIndex: target.inputIndex,
	},
});

export const runtimeFn = (items: RuntimeItemSchema.Type[]): RuntimeSchema.Type => ({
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
	items,
	jobs: [],
	jobQueue: [],
});

export const validRuntimeFn = (count: number, stored = false): RuntimeSchema.Type => {
	const items: RuntimeItemSchema.Type[] = [];
	for (let index = 0; index < count; index++) {
		const owner = ownerFn(`owner:${index}`, "line", stored ? 2 : 1);
		owner.location = {
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: `batch-${Math.floor(index / 150)}`,
			}),
			position: {
				x: index % 15,
				y: Math.floor((index % 150) / 15),
			},
		};
		items.push(owner, deliveryFn(`delivery:${index}`, targetFn(owner.id)));
		if (stored) items.push(storedFn(`stored:${index}`, targetFn(owner.id)));
	}
	return runtimeFn(items);
};
