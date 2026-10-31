import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect, Result } from "effect";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { RuntimeCheckIssueEnumSchema } from "~/game-runtime/schema/RuntimeCheckIssueEnumSchema";
import type { RuntimeCheckIssueSchema } from "~/game-runtime/schema/RuntimeCheckIssueSchema";

const config = createJobTestConfig();
const job = {
	id: "job:outer",
	ownerItemId: "runtime:owner",
	lineUid: "line:forge:run",
	executionUid: readItemLineUseUidFn({
		type: "production",
		uid: "line:forge:run",
	}),
	durationMs: 1_000,
	remainingMs: 500,
};
const owner = {
	id: "runtime:owner",
	itemUid: "forge",
	location: {
		scope: "board" as const,
		space: readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
		position: {
			x: 0,
			y: 0,
		},
	},
};
const consumedRoot = {
	id: "runtime:consumed-root",
	itemUid: "water",
	location: {
		scope: "job" as const,
		jobId: job.id,
		inputIndex: 0,
	},
};
const consumedRoots = [
	consumedRoot,
	{
		...consumedRoot,
		id: "runtime:consumed-root:2",
	},
	{
		...consumedRoot,
		id: "runtime:consumed-root:3",
	},
];
const reservedRoot = {
	id: "runtime:reserved-tool",
	itemUid: "tool",
	location: {
		scope: "reserved" as const,
		jobId: job.id,
		inputIndex: 1,
	},
};

describe("fromStateFx job material invariants", () => {
	it("hydrates paid cohorts and rejects missing, oversized or misclassified Job materials", () => {
		const state = {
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
				...consumedRoots,
				reservedRoot,
			],
			jobs: [
				job,
			],
			jobQueue: [],
		} satisfies StateSchema.Type;
		const runtime = Effect.runSync(
			fromStateFx({
				state,
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);

		expect(runtime.items.find((item) => item.id === consumedRoot.id)?.location).toEqual(
			consumedRoot.location,
		);
		const invalidCohorts = [
			{
				items: [
					owner,
				],
				issue: {
					type: RuntimeCheckIssueEnumSchema.enum.JobMaterialQuantity,
					jobId: job.id,
					ownerItemId: owner.id,
					inputIndex: 0,
					quantity: 0,
					required: {
						min: 3,
						max: 3,
					},
				},
			},
			{
				items: [
					owner,
					...consumedRoots,
					{
						...consumedRoot,
						id: "runtime:excess",
					},
					reservedRoot,
				],
				issue: {
					type: RuntimeCheckIssueEnumSchema.enum.JobMaterialQuantity,
					jobId: job.id,
					ownerItemId: owner.id,
					inputIndex: 0,
					quantity: 4,
					required: {
						min: 3,
						max: 3,
					},
				},
			},
			{
				items: [
					owner,
					...consumedRoots.map((item) => ({
						...item,
						location: {
							...item.location,
							scope: "reserved" as const,
						},
					})),
					reservedRoot,
				],
				issue: {
					type: RuntimeCheckIssueEnumSchema.enum.JobMaterialInput,
					jobId: job.id,
					itemId: consumedRoot.id,
					location: {
						...consumedRoot.location,
						scope: "reserved" as const,
					},
					reason: "mode-mismatch",
				},
			},
			{
				items: [
					owner,
					...consumedRoots,
					{
						...reservedRoot,
						location: {
							...reservedRoot.location,
							scope: "job" as const,
						},
					},
				],
				issue: {
					type: RuntimeCheckIssueEnumSchema.enum.JobMaterialInput,
					jobId: job.id,
					itemId: reservedRoot.id,
					location: {
						...reservedRoot.location,
						scope: "job" as const,
					},
					reason: "mode-mismatch",
				},
			},
		] satisfies ReadonlyArray<{
			readonly items: StateSchema.Type["items"];
			readonly issue: RuntimeCheckIssueSchema.Type;
		}>;
		for (const { items, issue } of invalidCohorts) {
			const rejected = Effect.runSync(
				Effect.flip(
					fromStateFx({
						state: {
							...state,
							items,
							jobs: [
								{
									...job,
									remainingMs: 0,
								},
							],
						},
					}),
				).pipe(
					useGameFx({
						config,
					}),
				),
			);
			expect(rejected).toMatchObject({
				_tag: "RuntimeInvalidError",
				result: {
					issues: expect.arrayContaining([
						issue,
					]),
				},
			});
		}
	});

	it("rejects persisted consumed roots with nested owned descendants", () => {
		const state = {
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
				consumedRoot,
				{
					id: "runtime:nested-owner",
					itemUid: "forge",
					location: {
						scope: "input" as const,
						ownerItemId: consumedRoot.id,
						executionUid: readItemLineUseUidFn({
							type: "production",
							uid: "line:forge:run",
						}),
						inputIndex: 1,
					},
				},
				{
					id: "runtime:nested-water",
					itemUid: "water",
					location: {
						scope: "input" as const,
						ownerItemId: "runtime:nested-owner",
						executionUid: readItemLineUseUidFn({
							type: "production",
							uid: "line:forge:run",
						}),
						inputIndex: 0,
					},
				},
			],
			jobs: [
				job,
			],
			jobQueue: [],
		} satisfies StateSchema.Type;
		const result = Effect.runSync(
			Effect.result(
				fromStateFx({
					state,
				}).pipe(
					useGameFx({
						config,
					}),
				),
			),
		);

		expect(Result.isFailure(result)).toBe(true);
		if (Result.isFailure(result)) {
			expect(result.failure).toMatchObject({
				_tag: "RuntimeInvalidError",
				result: {
					issues: expect.arrayContaining([
						expect.objectContaining({
							itemId: consumedRoot.id,
							ownedItemIds: expect.arrayContaining([
								"runtime:nested-owner",
								"runtime:nested-water",
							]),
							type: RuntimeCheckIssueEnumSchema.enum.JobConsumedMaterialState,
						}),
					]),
				},
			});
		}
	});

	it("rejects persisted committed work beneath one consumed root", () => {
		const childJob = {
			id: "job:nested",
			ownerItemId: "runtime:nested-owner",
			lineUid: "line:forge:run",
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: "line:forge:run",
			}),
			durationMs: 1_000,
			remainingMs: 500,
		};
		const state = {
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
				consumedRoot,
				{
					id: "runtime:nested-owner",
					itemUid: "forge",
					location: {
						scope: "input" as const,
						ownerItemId: consumedRoot.id,
						executionUid: readItemLineUseUidFn({
							type: "production",
							uid: "line:forge:run",
						}),
						inputIndex: 1,
					},
				},
				{
					id: "runtime:nested-material",
					itemUid: "tool",
					location: {
						scope: "reserved" as const,
						jobId: childJob.id,
						inputIndex: 1,
					},
				},
			],
			jobs: [
				job,
				childJob,
			],
			jobQueue: [],
		} satisfies StateSchema.Type;
		const result = Effect.runSync(
			Effect.result(
				fromStateFx({
					state,
				}).pipe(
					useGameFx({
						config,
					}),
				),
			),
		);

		expect(Result.isFailure(result)).toBe(true);
		if (Result.isFailure(result)) {
			expect(result.failure).toMatchObject({
				_tag: "RuntimeInvalidError",
				result: {
					issues: expect.arrayContaining([
						expect.objectContaining({
							itemId: consumedRoot.id,
							ownedJobIds: [
								childJob.id,
							],
							type: RuntimeCheckIssueEnumSchema.enum.JobConsumedMaterialState,
						}),
					]),
				},
			});
		}
	});
});

it("hydrates one stateful reserved instance with its passive owned subtree intact", () => {
	const spentConfig = createJobTestConfig();
	const worker = spentConfig.items.forge;
	const reservedInput = worker.lines[0].input[1];
	if (reservedInput.type !== "materials") throw new Error("Expected material fixture.");
	reservedInput.query.selector = {
		type: "item",
		itemUid: "forge",
	};
	const state = {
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
			...consumedRoots,
			{
				id: "runtime:reserved-worker",
				itemUid: "forge",
				location: {
					scope: "reserved" as const,
					jobId: job.id,
					inputIndex: 1,
				},
			},
			{
				id: "runtime:reserved-water",
				itemUid: "water",
				location: {
					scope: "input" as const,
					ownerItemId: "runtime:reserved-worker",
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "line:forge:run",
					}),
					inputIndex: 0,
				},
			},
		],
		jobs: [
			job,
		],
		jobQueue: [],
	} satisfies StateSchema.Type;
	const runtime = Effect.runSync(
		fromStateFx({
			state,
		}).pipe(
			useGameFx({
				config: spentConfig,
			}),
		),
	);

	expect(runtime.items.find((item) => item.id === "runtime:reserved-worker")).toMatchObject({
		location: {
			scope: "reserved",
			jobId: job.id,
			inputIndex: 1,
		},
	});
	expect(
		runtime.items.find((item) => item.id === "runtime:reserved-water")?.location,
	).toMatchObject({
		scope: "input",
		ownerItemId: "runtime:reserved-worker",
	});
});
