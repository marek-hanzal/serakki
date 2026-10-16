import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";

export const sourceConfig = createJobTestConfig();
export const config = prepareGameConfigFn(sourceConfig);
export const board = {
	scope: "board",
	space: 0,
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
	cheats: {
		enabled: false,
		everEnabled: false,
		speedUpGameplay: false,
	},
	currentSpace: 0,
	templateUidBySpace: {},
	items: [
		itemFn("owner"),
	],
	jobs: [],
	jobQueue: [],
	defaultLineByOwnerItemId: {},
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
		durationMs: 1_000,
		remainingMs: 500,
	}));

export const queueFn = (ids: readonly string[]) =>
	ids.map((id) => ({
		id,
		ownerItemId: "owner",
		lineUid: `line:${id}`,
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

export const deliveryCaseFn = () => {
	const outgoing = {
		...itemFn("outgoing"),
		location: {
			scope: "delivery" as const,
			phase: "outbound" as const,
			generation: 2,
			remainingDurationMs: 50,
			origin: {
				...board,
				diagnosticNotes: idsFn(101),
			},
			target: {
				kind: "line-input" as const,
				ownerItemId: "a",
				lineUid: "line:new",
				inputIndex: 0,
			},
		},
	};
	const returning = {
		...itemFn("returning"),
		location: {
			scope: "delivery" as const,
			phase: "returning" as const,
			generation: 3,
			remainingDurationMs: 50,
			origin: board,
			returnFrom: {
				...board,
				position: {
					x: 1,
					y: 0,
				},
			},
		},
	};
	const props = historyPropsFn(
		runtimeFn({
			items: [
				returning,
				itemFn("a"),
				outgoing,
			],
			defaultLineByOwnerItemId: {
				z: "line:z",
				unchanged: "same",
				a: "line:new",
			},
		}),
		runtimeFn({
			items: [
				itemFn("removed", sourceConfig.items.water),
			],
			defaultLineByOwnerItemId: {
				removed: "line:old",
				a: "line:old",
				unchanged: "same",
			},
		}),
	);
	return {
		props,
		outgoing,
		returning,
	};
};
