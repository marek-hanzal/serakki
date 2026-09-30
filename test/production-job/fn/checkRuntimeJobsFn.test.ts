import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { RuntimeCheckIssueEnumSchema } from "~/game-runtime/schema/RuntimeCheckIssueEnumSchema";
import { checkRuntimeJobsFn } from "~/production-job/fn/checkRuntimeJobsFn";

const config = createJobTestConfig(2);
const owner = {
	id: "runtime:forge",
	item: config.items.forge,
	location: {
		scope: "board",
		space: 0,
		position: {
			x: 0,
			y: 0,
		},
	},

	revision: "revision:owner",
} satisfies RuntimeItemSchema.Type;
const job = (id: string, overrides: Partial<RuntimeSchema.Type["jobs"][number]> = {}) => ({
	id,
	ownerItemId: owner.id,
	lineUid: "line:forge:run",
	durationMs: 1_000,
	remainingMs: 1_000,
	revision: `revision:${id}`,
	...overrides,
});

describe("checkRuntimeJobsFn", () => {
	it("rejects queued and active terminal work without its authored cause", () => {
		const terminalLine = {
			...config.items.forge!.lines[0]!,
			uid: "line:forge:terminal",
			trigger: "item-termination" as const,
			terminationCause: "expired" as const,
		};
		const terminalOwner = {
			...owner,
			item: {
				...owner.item,
				lines: [
					terminalLine,
				],
			},
		} satisfies RuntimeItemSchema.Type;
		const runtime = {
			cheats: {
				enabled: false,
				everEnabled: false,
				speedUpGameplay: false,
			},
			currentSpace: 0,
			templateUidBySpace: {},
			items: [
				terminalOwner,
			],
			jobs: [],
			jobQueue: [],
			defaultLineByOwnerItemId: {},
		} satisfies RuntimeSchema.Type;
		const request = {
			id: "request:terminal",
			ownerItemId: owner.id,
			lineUid: terminalLine.uid,
		};
		const activeJob = {
			...job("job:terminal"),
			lineUid: terminalLine.uid,
		};
		const terminalCauseIssues = (candidate: RuntimeSchema.Type) =>
			checkRuntimeJobsFn({
				runtime: candidate,
			}).filter(
				(issue) => issue.type === RuntimeCheckIssueEnumSchema.enum.JobTerminalCauseInvalid,
			);
		expect(
			terminalCauseIssues({
				...runtime,
				jobQueue: [
					request,
				],
			}),
		).toContainEqual({
			jobId: request.id,
			ownerItemId: owner.id,
			lineUid: terminalLine.uid,
			expectedCause: "expired",
			actualCause: undefined,
			type: RuntimeCheckIssueEnumSchema.enum.JobTerminalCauseInvalid,
		});
		expect(
			terminalCauseIssues({
				...runtime,
				jobs: [
					activeJob,
				],
			}),
		).toHaveLength(1);
		expect(
			terminalCauseIssues({
				...runtime,
				jobQueue: [
					{
						...request,
						terminalCause: "depleted",
					},
				],
			}),
		).toHaveLength(1);
		expect(
			terminalCauseIssues({
				...runtime,
				jobQueue: [
					{
						...request,
						terminalCause: "expired",
					},
				],
			}),
		).toEqual([]);
		const selfDepletedOwner = {
			...owner,
			item: {
				...owner.item,
				units: {
					amount: 1,
				},
			},
			remainingUnits: 0,
		} satisfies RuntimeItemSchema.Type;
		expect(
			terminalCauseIssues({
				...runtime,
				items: [
					selfDepletedOwner,
				],
				jobs: [
					{
						...job("job:self-depleted"),
						terminalCause: "depleted",
					},
				],
			}),
		).toEqual([]);
	});

	it("rejects a detached terminal owner without its one ordinary active job", () => {
		const detachedConfig = {
			...config,
			items: {
				...config.items,
				forge: {
					...config.items.forge!,
					units: {
						amount: 1,
					},
				},
			},
		};
		const detachedOwner = {
			...owner,
			item: detachedConfig.items.forge,
			remainingUnits: 0,
			location: {
				scope: "terminal",
				origin: owner.location,
			},
		} satisfies RuntimeItemSchema.Type;
		const runtime = {
			cheats: {
				enabled: false,
				everEnabled: false,
				speedUpGameplay: false,
			},
			currentSpace: 0,
			templateUidBySpace: {},
			items: [
				detachedOwner,
			],
			jobs: [],
			jobQueue: [],
			defaultLineByOwnerItemId: {},
		} satisfies RuntimeSchema.Type;
		const check = (candidate: RuntimeSchema.Type) =>
			Effect.runSync(
				checkRuntimeFx({
					runtime: candidate,
				}).pipe(
					useGameFx({
						config: detachedConfig,
					}),
				),
			);
		expect(check(runtime).issues).toContainEqual({
			itemId: owner.id,
			jobIds: [],
			requestIds: [],
			type: RuntimeCheckIssueEnumSchema.enum.JobDetachedOwnerInvalid,
		});
		expect(
			check({
				...runtime,
				jobs: [
					job("job:active"),
				],
			}).issues,
		).toEqual([]);
	});

	it("reports invalid jobs and job-owned material locations", () => {
		const invalidOwner = {
			...owner,
			location: {
				scope: "input",
				ownerItemId: owner.id,
				lineUid: "line:forge:run",
				inputIndex: 0,
			},
		} satisfies RuntimeItemSchema.Type;
		const runtime = {
			cheats: {
				enabled: false,
				everEnabled: false,
				speedUpGameplay: false,
			},
			currentSpace: 0,
			templateUidBySpace: {},
			items: [
				invalidOwner,
				{
					id: "runtime:tool:missing-job",
					item: config.items.tool,
					location: {
						scope: "reserved",
						jobId: "job:missing",
						inputIndex: 1,
					},

					revision: "revision:tool:missing-job",
				},
				{
					id: "runtime:tool:wrong-input",
					item: config.items.tool,
					location: {
						scope: "job",
						jobId: "job:third",
						inputIndex: 0,
					},

					revision: "revision:tool:wrong-input",
				},
				{
					id: "runtime:tool:missing-slot",
					item: config.items.tool,
					location: {
						scope: "reserved",
						jobId: "job:third",
						inputIndex: 99,
					},
					revision: "revision:tool:missing-slot",
				},
			],
			jobs: [
				job("job:valid"),
				job("job:valid"),
				job("job:third"),
				job("job:missing-owner", {
					ownerItemId: "runtime:missing",
				}),
				job("job:missing-line", {
					lineUid: "line:missing",
				}),
				job("job:invalid-time", {
					durationMs: 1_000,
					remainingMs: 2_000,
				}),
			],

			jobQueue: [],
			defaultLineByOwnerItemId: {},
		} satisfies RuntimeSchema.Type;
		expect(
			checkRuntimeJobsFn({
				runtime,
			}).map((issue) => issue.type),
		).toEqual([
			RuntimeCheckIssueEnumSchema.enum.DuplicateJobId,
			RuntimeCheckIssueEnumSchema.enum.JobOwnerMissing,
			RuntimeCheckIssueEnumSchema.enum.JobOwnerMultipleActive,
			RuntimeCheckIssueEnumSchema.enum.JobOwnerNotOnGrid,
			RuntimeCheckIssueEnumSchema.enum.JobOwnerNotOnGrid,
			RuntimeCheckIssueEnumSchema.enum.JobOwnerNotOnGrid,
			RuntimeCheckIssueEnumSchema.enum.JobOwnerNotOnGrid,
			RuntimeCheckIssueEnumSchema.enum.JobOwnerNotOnGrid,
			RuntimeCheckIssueEnumSchema.enum.JobLineMissing,
			RuntimeCheckIssueEnumSchema.enum.JobQueueExceeded,
			RuntimeCheckIssueEnumSchema.enum.JobTimeInvalid,
			RuntimeCheckIssueEnumSchema.enum.JobMaterialOrphan,
			RuntimeCheckIssueEnumSchema.enum.JobMaterialInput,
			RuntimeCheckIssueEnumSchema.enum.JobMaterialInput,
		]);
		expect(
			checkRuntimeJobsFn({
				runtime,
			})
				.filter((issue) => issue.type === RuntimeCheckIssueEnumSchema.enum.JobMaterialInput)
				.map((issue) => ({
					itemId: issue.itemId,
					reason: issue.reason,
				})),
		).toEqual([
			{
				itemId: "runtime:tool:wrong-input",
				reason: "selector-mismatch",
			},
			{
				itemId: "runtime:tool:missing-slot",
				reason: "slot-invalid",
			},
		]);
	});

	it("accepts a queue-only owner as a first-class runtime state", () => {
		const runtime = {
			cheats: {
				enabled: false,
				everEnabled: false,
				speedUpGameplay: false,
			},
			currentSpace: 0,
			templateUidBySpace: {},
			items: [
				owner,
			],
			jobs: [],
			jobQueue: [
				{
					id: "job:queued",
					ownerItemId: owner.id,
					lineUid: "line:forge:run",
				},
			],

			defaultLineByOwnerItemId: {},
		} satisfies RuntimeSchema.Type;
		const result = Effect.runSync(
			checkRuntimeFx({
				runtime,
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);

		expect(result.issues).toEqual([]);
	});
});

it("reports owned runtime state beneath one consumed job material root", () => {
	const consumedRoot = {
		...owner,
		id: "runtime:consumed-root",
		location: {
			scope: "job",
			jobId: "job:outer",
			inputIndex: 0,
		},
	} satisfies RuntimeItemSchema.Type;
	const runtime = {
		cheats: {
			enabled: false,
			everEnabled: false,
			speedUpGameplay: false,
		},
		currentSpace: 0,
		templateUidBySpace: {},
		items: [
			owner,
			consumedRoot,
			{
				id: "runtime:owned-water",
				item: config.items.water,
				location: {
					scope: "input",
					ownerItemId: consumedRoot.id,
					lineUid: "line:forge:run",
					inputIndex: 0,
				},

				revision: "revision:owned-water",
			},
		],
		jobs: [
			job("job:outer"),
		],

		jobQueue: [],
		defaultLineByOwnerItemId: {},
	} satisfies RuntimeSchema.Type;
	const result = Effect.runSync(
		checkRuntimeFx({
			runtime,
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);

	expect(result.issues).toContainEqual({
		itemId: consumedRoot.id,
		jobId: "job:outer",
		ownedItemIds: [
			"runtime:owned-water",
		],
		ownedJobIds: [],
		requestIds: [],
		type: RuntimeCheckIssueEnumSchema.enum.JobConsumedMaterialState,
	});
});
