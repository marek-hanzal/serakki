import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import {
	inputRuntimeTestConfig,
	sourceLocation,
	workshopLocation,
} from "~test/production-input/support/inputRuntimeTestConfig";
import type { DeliveryRuntimeItemSchema } from "~/game-runtime/schema/DeliveryRuntimeItemSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

export const owner: RuntimeItemSchema.Type = {
	id: "owner",
	revision: "owner",
	item: inputRuntimeTestConfig.items.workshop!,
	location: workshopLocation,
};

export const outboundFn = (id: string, x: number, remainingDurationMs = 100) =>
	({
		id,
		revision: id,
		item: inputRuntimeTestConfig.items.water!,
		location: {
			scope: "delivery",
			phase: "outbound",
			generation: 0,
			remainingDurationMs,
			origin: sourceLocation(x),
			target: {
				kind: "line-input",
				ownerItemId: owner.id,
				executionUid: readLineExecutionUidFn({
					type: "production",
					uid: "line:workshop:build",
				}),
				inputIndex: 0,
			},
		},
	}) satisfies DeliveryRuntimeItemSchema.Type;

export const returningFn = (index: number, remainingDurationMs = 10000) => {
	const origin = {
		scope: "board" as const,
		space: readSpaceInstanceIdFn({
			spaceUid: `batch-${Math.floor(index / 150)}`,
		}),
		position: {
			x: index % 15,
			y: Math.floor((index % 150) / 15),
		},
	};
	return {
		id: `delivery:${index}`,
		revision: `revision:${index}`,
		item: inputRuntimeTestConfig.items.water!,
		location: {
			scope: "delivery",
			phase: "returning",
			generation: 1,
			remainingDurationMs,
			origin,
			returnFrom: origin,
		},
	} satisfies DeliveryRuntimeItemSchema.Type;
};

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
