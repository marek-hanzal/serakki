import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

import { createJobTestConfig } from "~test/line-execution/support/jobTestConfig";

export const sourceConfig = createJobTestConfig();
export const config = prepareGameConfigFn(sourceConfig);
export const board = {
	scope: "board",
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x: 0,
		y: 0,
	},
} as const;

// Diagnostic fixtures exercise snapshot shape and ordering, not engine admission.
export const itemFn = (id: string, item = sourceConfig.items.forge): RuntimeItemSchema.Type => ({
	id,
	item,
	location: board,
	revision: "revision:test",
});

export const runtimeFn = (patch: Partial<RuntimeSchema.Type> = {}): RuntimeSchema.Type => ({
	time: 720,
	cheats: {
		enabled: false,
		everEnabled: false,
		speedUpGameplay: false,
	},
	currentSpace: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	spaceUidByInstance: {
		[readSpaceInstanceIdFn({
			spaceUid: "home",
		})]: "home",
	},
	items: [
		itemFn("owner"),
	],
	jobs: [],
	jobQueue: [],
	defaultProductionByOwnerItemId: {},
	...patch,
});

export const transitionFn = (
	runtime: RuntimeSchema.Type,
	previousRuntime: RuntimeSchema.Type | null = runtimeFn(),
): CommittedTransitionSchema.Type => ({
	sequence: 1,
	runtime,
	previousRuntime,
	events: [],
});

export const historyPropsFn = (
	runtime: RuntimeSchema.Type,
	previousRuntime: RuntimeSchema.Type | null = runtimeFn(),
) => ({
	config,
	transition: transitionFn(runtime, previousRuntime),
	observedAt: "2026-10-10T00:00:00.000Z",
	elapsedSincePreviousMs: previousRuntime === null ? null : 16,
});

export const jobsFn = (ids: readonly string[]) =>
	ids.map((id) => ({
		id,
		ownerItemId: "owner",
		lineUid: `line:${id}`,
		executionUid: readLineExecutionUidFn({
			type: "production",
			uid: `line:${id}`,
		}),
		durationMs: 1_000,
		remainingMs: 500,
	}));

export const queueFn = (ids: readonly string[]) =>
	ids.map((id) => ({
		id,
		ownerItemId: "owner",
		executionUid: readLineExecutionUidFn({
			type: "production",
			uid: `line:${id}`,
		}),
	}));

export const idsFn = (count: number, prefix = "entry") =>
	Array.from(
		{
			length: count,
		},
		(_, index) => `${prefix}:${index}`,
	);

export const identityRuntimesFn = () => {
	return [
		runtimeFn({
			items: [
				itemFn("same", {
					...sourceConfig.items.forge,
					title: "stale runtime title",
				}),
				itemFn("same", sourceConfig.items.water),
				itemFn("unconfigured", {
					...sourceConfig.items.tool,
					uid: "removed-uid",
					title: "Runtime fallback",
				}),
			],
		}),
		runtimeFn({
			items: [
				itemFn("same", sourceConfig.items.tool),
				itemFn("removed", sourceConfig.items.water),
			],
		}),
	];
};
