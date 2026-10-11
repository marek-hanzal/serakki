import { Effect } from "effect";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import { expect, it } from "vitest";

import { readBoardLineStatusFx } from "~/editor-board/fx/readBoardLineStatusFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { startFx } from "~/game-start/fx/startFx";
import { runTickRuntimeByFx } from "~test/game-tick/support/runTickRuntimeByFx";
import {
	blockedCompletionOwnerId,
	createBlockedCompletionTestConfig,
	prepareBlockedCompletionRuntimeFx,
} from "~test/game-tick/support/blockedCompletionTestRuntime";
import { useGameFx } from "~test/support/useGameFx";
import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";

it("keeps line_status readable for a passive Board item without a queue", () => {
	const status = Effect.runSync(
		Effect.gen(function* () {
			yield* startFx();
			const runtime = yield* readRuntimeFx();
			const owner = runtime.items.find((item) => item.item.uid === "water");
			if (owner === undefined) throw new Error("Passive Board item is missing.");
			return yield* readBoardLineStatusFx({
				ownerItemId: owner.id,
				runtime,
			});
		}).pipe(
			useGameFx({
				config: editorTestConfig,
			}),
		),
	);

	expect(status.queue).toBeNull();
	expect(status.lines).toEqual([]);
	expect(status.jobs).toEqual([]);
});

it("reports captured work and committed inputs while a zero-time job still awaits settlement", () => {
	const status = Effect.runSync(
		Effect.gen(function* () {
			yield* prepareBlockedCompletionRuntimeFx();
			yield* runTickRuntimeByFx({
				elapsedMs: 1_000,
			});
			const runtime = yield* readRuntimeFx();
			const job = runtime.jobs.find(
				(entry) => entry.ownerItemId === blockedCompletionOwnerId,
			);
			if (job === undefined) throw new Error("Blocked job fixture did not retain its job.");
			return yield* readBoardLineStatusFx({
				ownerItemId: blockedCompletionOwnerId,
				runtime: {
					...runtime,
					jobs: runtime.jobs.map((entry) =>
						entry.id === job.id
							? {
									...entry,
									durationMs: 1_234,
								}
							: entry,
					),
				},
			});
		}).pipe(
			useGameFx({
				config: createBlockedCompletionTestConfig(),
			}),
		),
	);

	expect(status.jobs).toHaveLength(1);
	expect(status.jobs[0]).toMatchObject({
		durationMs: 1_234,
		remainingMs: 0,
		status: "awaiting-outcome",
		canContinue: true,
		blockers: [],
		materials: {
			consumed: 3,
			reserved: 1,
		},
	});
	expect(status.queue?.used).toBeGreaterThanOrEqual(1);
	expect(
		status.lines.every(
			(line) =>
				!line.start.allowed &&
				line.start.blockers.some((blocker) => blocker.type === "owner-busy"),
		),
	).toBe(true);
});

it("explains paused work with original rule indexes while keeping exhausted new-start admission separate", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* prepareBlockedCompletionRuntimeFx();
			const runtime = yield* readRuntimeFx();
			const owner = runtime.items.find((item) => item.id === blockedCompletionOwnerId)!;
			const query = {
				selector: {
					type: "item" as const,
					itemUid: "blockedForge",
				},
				distance: "any" as const,
			};
			const gated = {
				...owner,
				remainingUnits: 0,
				item: {
					...owner.item,
					units: {
						amount: 1,
					},
					lines: owner.item.lines.map(
						(line): LineSchema.Type => ({
							...line,
							rules: [
								{
									type: "show" as const,
									when: [
										{
											type: "exists" as const,
											query,
										},
									],
								},
								{
									type: "enable" as const,
									hint: "Need light",
									when: [
										{
											type: "count" as const,
											query,
											count: 0,
										},
									],
								},
								{
									type: "disable" as const,
									when: [
										{
											type: "exists" as const,
											query,
										},
									],
								},
							],
						}),
					),
				},
			} satisfies RuntimeItemSchema.Type;
			const paused = yield* readBoardLineStatusFx({
				ownerItemId: owner.id,
				runtime: {
					...runtime,
					items: runtime.items.map((item) => (item.id === owner.id ? gated : item)),
				},
			});
			const resumedOwner = {
				...gated,
				item: {
					...gated.item,
					lines: gated.item.lines.map((line) => ({
						...line,
						rules: [],
					})),
				},
			};
			const resumed = yield* readBoardLineStatusFx({
				ownerItemId: owner.id,
				runtime: {
					...runtime,
					items: runtime.items.map((item) =>
						item.id === owner.id ? resumedOwner : item,
					),
				},
			});
			return {
				paused,
				resumed,
			};
		}).pipe(
			useGameFx({
				config: createBlockedCompletionTestConfig(),
			}),
		),
	);
	const ruleBlockers = [
		{
			type: "enable-rule-unmet",
			ruleIndex: 1,
			hint: "Need light",
		},
		{
			type: "disable-rule-active",
			ruleIndex: 2,
		},
	];
	expect(result.paused.jobs[0]).toMatchObject({
		status: "paused",
		canContinue: false,
		blockers: ruleBlockers,
	});
	expect(result.paused.lines[0]?.ruleBlockers).toEqual(ruleBlockers);
	expect(result.paused.lines[0]?.enqueue.blockers).toContainEqual({
		type: "owner-unavailable",
	});
	expect(result.resumed.jobs[0]).toMatchObject({
		status: "running",
		canContinue: true,
		blockers: [],
	});
	expect(result.resumed.lines[0]?.enqueue.allowed).toBe(false);
	expect(result.resumed.lines[0]?.start.allowed).toBe(false);
});

it("retains hidden interval Jobs and their occupied queue slots without any manual Lines", () => {
	const status = Effect.runSync(
		Effect.gen(function* () {
			yield* prepareBlockedCompletionRuntimeFx();
			const runtime = yield* readRuntimeFx();
			return yield* readBoardLineStatusFx({
				ownerItemId: blockedCompletionOwnerId,
				runtime: {
					...runtime,
					jobs: runtime.jobs.map((job) =>
						job.ownerItemId === blockedCompletionOwnerId
							? {
									...job,
									remainingMs: 0,
								}
							: job,
					),
					items: runtime.items.map((item) =>
						item.id === blockedCompletionOwnerId
							? {
									...item,
									item: {
										...item.item,
										maxQueueSize: 1,
										interval: {
											intervalMs: 1_000,
										},
										lines: item.item.lines.map((line) => ({
											...line,
											trigger: "clock-interval" as const,
											default: false,
											show: false,
										})),
									},
								}
							: item,
					),
				},
			});
		}).pipe(
			useGameFx({
				config: createBlockedCompletionTestConfig(),
			}),
		),
	);
	expect(status.lines).toEqual([]);
	expect(status.jobs).toHaveLength(1);
	expect(status.jobs[0]).toMatchObject({
		remainingMs: 0,
		status: "awaiting-outcome",
	});
	expect(status.queue).toEqual({
		used: 1,
		capacity: 1,
		available: false,
	});
});
