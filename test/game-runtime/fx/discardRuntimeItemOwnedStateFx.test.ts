import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { Effect, Result } from "effect";
import { expect, it } from "vitest";

import { discardRuntimeItemOwnedStateFx } from "~/game-runtime/fx/discardRuntimeItemOwnedStateFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { createJobTestConfig } from "~test/line-execution/support/jobTestConfig";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";

const config = createJobTestConfig();
const board = {
	scope: "board" as const,
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x: 0,
		y: 0,
	},
};

const root = {
	id: "runtime:root",
	item: config.items.forge,
	location: board,

	revision: "revision:root",
};

const passiveChild = {
	id: "runtime:child",
	item: config.items.water,
	location: {
		scope: "input" as const,
		ownerItemId: root.id,
		executionUid: readLineExecutionUidFn({
			type: "production",
			uid: "line:forge:run",
		}),
		inputIndex: 0,
	},

	revision: "revision:child",
};

it("discards passive input descendants and default-line intent while preserving the root", () => {
	const runtime = {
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
			root,
			passiveChild,
		],
		jobs: [],
		jobQueue: [],
		defaultProductionByOwnerItemId: {
			[root.id]: "line:forge:run",
			[passiveChild.id]: "line:missing",
			"runtime:unrelated": "line:unrelated",
		},
	} satisfies RuntimeSchema.Type;
	const result = Effect.runSync(
		discardRuntimeItemOwnedStateFx({
			ownerItemId: root.id,
			runtime,
		}).pipe(Effect.provideService(GameConfigFx, prepareGameConfigFn(config))),
	);

	expect(result.events).toEqual([
		{
			type: "item:removed",
			snapshot: passiveChild,
		},
	]);
	expect(result.runtime.items).toEqual([
		root,
	]);
	expect(result.runtime.jobQueue).toEqual([]);
	expect(result.runtime.defaultProductionByOwnerItemId).toEqual({
		"runtime:unrelated": "line:unrelated",
	});
});
it("clears a leaf's explicit-null Default and still reconciles an unrelated outbound claim", () => {
	const origin = {
		...board,
		position: {
			x: 1,
			y: 0,
		},
	};
	const delivery = {
		id: "runtime:delivery",
		item: config.items.water,
		revision: "revision:delivery",
		location: {
			scope: "delivery" as const,
			phase: "outbound" as const,
			generation: 2,
			origin,
			remainingDurationMs: 100,
			target: {
				kind: "line-input" as const,
				ownerItemId: "departed-owner",
				executionUid: readLineExecutionUidFn({
					type: "production",
					uid: "line:forge:run",
				}),
				inputIndex: 0,
			},
		},
	};
	// This unpublished draft needs reconciliation because its claim target has already departed.
	const runtime = {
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
			root,
			delivery,
		],
		jobs: [],
		jobQueue: [],
		defaultProductionByOwnerItemId: {
			[root.id]: null,
		},
	} satisfies RuntimeSchema.Type;
	const before = structuredClone(runtime);
	let revisions = 0;
	const result = Effect.runSync(
		discardRuntimeItemOwnedStateFx({
			ownerItemId: root.id,
			runtime,
		}).pipe(
			Effect.provideService(GameConfigFx, prepareGameConfigFn(config)),
			Effect.provideService(
				RuntimeIdentityFx,
				Effect.sync(() => `discard:${++revisions}`),
			),
		),
	);
	expect(result).toEqual({
		events: [],
		runtime: {
			...runtime,
			defaultProductionByOwnerItemId: {},
			items: [
				root,
				{
					...delivery,
					revision: "revision:discard:1",
					location: {
						scope: "delivery",
						phase: "returning",
						generation: 3,
						origin,
						returnFrom: origin,
						remainingDurationMs: 300,
					},
				},
			],
		},
	});
	expect(revisions).toBe(1);
	expect(result.runtime.items[0]).toBe(root);
	expect(result.runtime.jobs).toBe(runtime.jobs);
	expect(runtime).toEqual(before);
});
it("rejects active or queued work anywhere beneath the discarded ownership tree", () => {
	for (const mode of [
		"active",
		"queued",
	] as const) {
		const busyId = mode === "active" ? "job:child" : "request:child";
		const busyEntry = {
			id: busyId,
			ownerItemId: passiveChild.id,
			executionUid: readLineExecutionUidFn({
				type: "production",
				uid: "line:missing",
			}),
		};
		const runtime = {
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
				root,
				passiveChild,
				...(mode === "active"
					? [
							{
								id: "runtime:job-material",
								item: config.items.tool,
								location: {
									scope: "reserved" as const,
									jobId: busyId,
									inputIndex: 1,
								},

								revision: "revision:job-material",
							},
						]
					: []),
			],
			jobs:
				mode === "active"
					? [
							{
								lineUid: "line:missing",
								...busyEntry,
								durationMs: 200,
								remainingMs: 200,
							},
						]
					: [],
			jobQueue:
				mode === "queued"
					? [
							busyEntry,
						]
					: [],
			defaultProductionByOwnerItemId: {},
		} satisfies RuntimeSchema.Type;
		const result = Effect.runSync(
			Effect.result(
				discardRuntimeItemOwnedStateFx({
					ownerItemId: root.id,
					runtime,
				}).pipe(Effect.provideService(GameConfigFx, prepareGameConfigFn(config))),
			),
		);

		expect(Result.isFailure(result)).toBe(true);
		if (Result.isFailure(result)) {
			expect(result.failure).toMatchObject({
				_tag: "JobOwnerBusyError",
				ownerItemId: root.id,
				...(mode === "active"
					? {
							jobIds: [
								busyId,
							],
						}
					: {
							requestIds: [
								busyId,
							],
						}),
			});
		}
		expect(runtime.items).toHaveLength(mode === "active" ? 3 : 2);
		expect(runtime.jobs).toHaveLength(mode === "active" ? 1 : 0);
		expect(runtime.jobQueue).toHaveLength(mode === "queued" ? 1 : 0);
	}
});
