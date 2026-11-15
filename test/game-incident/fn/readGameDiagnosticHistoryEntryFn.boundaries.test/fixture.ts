import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

import { createJobTestConfig, JobTestUids as U } from "~test/production-job/support/jobTestConfig";

export const sourceConfig = createJobTestConfig();
export const config = prepareGameConfigFn(sourceConfig);
export const board = {
	space: 1,
	position: {
		x: 0,
		y: 0,
	},
} as const;

// Diagnostic fixtures exercise snapshot shape and ordering, not engine admission.
export const itemFn = (id: number, item = sourceConfig.items[U.forge]): RuntimeItemSchema.Type => ({
	id,
	item,
	location: board,
	revision: 50,
});

export const runtimeFn = (patch: Partial<RuntimeSchema.Type> = {}): RuntimeSchema.Type => ({
	time: 720,
	cheats: {
		everEnabled: false,
		speedUpGameplay: false,
	},
	currentSpace: 1,
	spaces: [
		{
			id: 1,
			ownerId: 0,
			creatingDef: U.home,
			activeDef: U.home,
		},
	],
	items: [
		itemFn(2),
	],
	jobs: [],
	...patch,
});

export const transitionFn = (
	runtime: RuntimeSchema.Type,
	previousRuntime: RuntimeSchema.Type | null = runtimeFn(),
): CommittedTransitionSchema.Type => ({
	sequence: 1,
	random: [
		1,
		2,
		3,
		4,
	],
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

export const jobsFn = (ids: readonly number[]) =>
	ids.map((id) => ({
		id,
		ownerItemId: 2,
		productionUid: U.line,
		durationMs: 1_000,
		remainingMs: 500,
	}));

export const idsFn = (count: number, first = 100) =>
	Array.from(
		{
			length: count,
		},
		(_, index) => first + index,
	);

export const identityRuntimesFn = () => {
	return [
		runtimeFn({
			items: [
				itemFn(3, {
					...sourceConfig.items[U.forge],
					title: "stale runtime title",
				}),
				itemFn(3, sourceConfig.items[U.water]),
				itemFn(4, {
					...sourceConfig.items[U.tool],
					uid: 14,
					title: "Runtime fallback",
				}),
			],
		}),
		runtimeFn({
			items: [
				itemFn(3, sourceConfig.items[U.tool]),
				itemFn(5, sourceConfig.items[U.water]),
			],
		}),
	];
};
