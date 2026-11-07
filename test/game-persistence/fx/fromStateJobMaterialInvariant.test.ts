import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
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
	it("hydrates paid work without Consume identities and rejects missing, oversized or misclassified reservations", () => {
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

		expect(runtime.items.map((item) => item.id)).toEqual([
			owner.id,
			reservedRoot.id,
		]);
		expect(runtime.jobs).toEqual([
			job,
		]);
		const invalidCohorts = [
			{
				items: [
					owner,
				],
				issue: {
					type: RuntimeCheckIssueEnumSchema.enum.JobMaterialQuantity,
					jobId: job.id,
					ownerItemId: owner.id,
					inputIndex: 1,
					quantity: 0,
					required: 1,
				},
			},
			{
				items: [
					owner,
					reservedRoot,
					{
						...reservedRoot,
						id: "runtime:excess",
					},
				],
				issue: {
					type: RuntimeCheckIssueEnumSchema.enum.JobMaterialQuantity,
					jobId: job.id,
					ownerItemId: owner.id,
					inputIndex: 1,
					quantity: 2,
					required: 1,
				},
			},
			{
				items: [
					owner,
					{
						...reservedRoot,
						itemUid: "water",
						location: {
							...reservedRoot.location,
							inputIndex: 0,
						},
					},
				],
				issue: {
					type: RuntimeCheckIssueEnumSchema.enum.JobMaterialInput,
					jobId: job.id,
					itemId: reservedRoot.id,
					location: {
						...reservedRoot.location,
						inputIndex: 0,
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
});

it("hydrates one stateful reserved instance with its passive owned subtree intact", () => {
	const spentConfig = createJobTestConfig();
	const worker = spentConfig.items.forge;
	const reservedInput = worker.production!.lines[0].input[1];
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
