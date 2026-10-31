import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import {
	constantConditions,
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { Effect } from "effect";
import { match } from "ts-pattern";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { advanceRuntimeStepFx } from "~/game-tick/fx/advanceRuntimeStepFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { inputRuntimeTestConfig } from "~test/production-input/support/inputRuntimeTestConfig";
import { useGameFx } from "~test/support/useGameFx";
import { config as baseConfig, jobFn, runtimeFn } from "./advanceRuntimeStepFx.jobs.test/fixtures";

const config = GameConfigSchema.parse({
	...baseConfig,
	items: {
		workshop: {
			...constantConditions,
			...baseConfig.items.workshop,
			production: {
				...baseConfig.items.workshop!.production,
				maxQueueSize: 8,
				lines: [
					...baseConfig.items.workshop!.production!.lines,
					{
						uid: "line:buffer",
						lineUid: "line:buffer",
						runtimeMs: 0,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
				],
			},
			lifetime: {
				durationMs: 1000,
				lines: [],
			},
			interval: {
				intervalMs: 100,
				lines: [
					{
						lineUid: "line:pulse",
						weight: 1,
					},
				],
			},
			lines: [
				...baseConfig.items.workshop!.lines,
				{
					...constantLineConditions,
					uid: "line:buffer",
					title: "Buffer",
					input: inputRuntimeTestConfig.items.workshop!.lines[0]!.input,
				},
				{
					...constantLineConditions,
					uid: "line:pulse",
					title: "Pulse",
					input: [],
				},
			],
		},
		water: {
			...constantConditions,
			...inputRuntimeTestConfig.items.water,
			lifetime: {
				durationMs: 300,
				lines: [],
			},
			interval: {
				intervalMs: 100,
				lines: [],
			},
		},
	},
});

it("freezes sleeping queues, running and ready Jobs and own clocks while tops, rooms and held material advance", () => {
	const room = readSpaceInstanceIdFn({
		spaceUid: "home",
		ownerItemId: "owner:0",
	});
	const base = runtimeFn(7);
	const runtime = {
		...base,
		spaceUidByInstance: {
			...base.spaceUidByInstance,
			[room]: "home",
		},
		items: [
			...base.items.map((item, index) => ({
				...item,
				item: config.items.workshop!,
				schedule: {
					remainingDurationMs: index === 2 ? 0 : 1000,
					remainingIntervalMs: 100,
					pulseSequence: 0,
				},
				...(index === 0
					? {
							inventories: {
								home: room,
							},
						}
					: {}),
				location: match(index)
					.with(0, 2, 4, () => ({
						scope: "stack" as const,
						ownerItemId: `owner:${index + 1}`,
					}))
					.with(6, () => ({
						scope: "board" as const,
						space: room,
						position: {
							x: 0,
							y: 0,
						},
					}))
					.otherwise(() => item.location),
			})),
			{
				id: "held-water",
				revision: "revision:water",
				item: config.items.water!,
				location: {
					scope: "input" as const,
					ownerItemId: "owner:0",
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "line:buffer",
					}),
					inputIndex: 0,
				},
				schedule: {
					remainingDurationMs: 300,
					remainingIntervalMs: 100,
					pulseSequence: 0,
				},
			},
		],
		jobs: base.jobs
			.filter((job) => job.ownerItemId !== "owner:4")
			.map((job, index) =>
				match(index)
					.with(0, () => jobFn(0, 100))
					.with(2, () => jobFn(2, 0))
					.otherwise(() => job),
			),
		jobQueue: [
			{
				id: "waiting",
				ownerItemId: "owner:4",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:workshop:build",
				}),
			},
		],
	} satisfies RuntimeSchema.Type;
	const result = Effect.runSync(
		advanceRuntimeStepFx(runtime).pipe(
			useGameFx({
				config,
			}),
		),
	);

	for (const id of [
		"owner:0",
		"owner:2",
		"owner:4",
	]) {
		expect(result.runtime.items.find((item) => item.id === id)?.schedule).toBe(
			runtime.items.find((item) => item.id === id)?.schedule,
		);
		expect(result.runtime.jobQueue.filter((request) => request.ownerItemId === id)).toEqual(
			runtime.jobQueue.filter((request) => request.ownerItemId === id),
		);
	}
	expect(result.runtime.jobs.find((job) => job.id === "job:0")?.remainingMs).toBe(100);
	expect(result.runtime.jobs.find((job) => job.id === "job:2")?.remainingMs).toBe(0);
	expect(result.runtime.jobs.some((job) => job.ownerItemId === "owner:4")).toBe(false);
	for (const id of [
		"owner:1",
		"owner:3",
		"owner:5",
		"owner:6",
	]) {
		expect(result.runtime.jobs.find((job) => job.ownerItemId === id)?.remainingMs).toBe(499900);
		expect(
			result.runtime.items.find((item) => item.id === id)?.schedule?.remainingDurationMs,
		).toBe(900);
	}
	expect(result.runtime.items.find((item) => item.id === "held-water")?.schedule).toEqual({
		remainingDurationMs: 200,
		remainingIntervalMs: 100,
		pulseSequence: 1,
	});
	expect(result.facts.some((fact) => fact.type === "job:completed")).toBe(false);
});

it("defers a form restored during completion until the next step for both ready work and own clocks", () => {
	const wakeConfig = GameConfigSchema.parse({
		...baseConfig,
		items: {
			workshop: {
				...constantConditions,
				...baseConfig.items.workshop,
				lifetime: {
					durationMs: 1000,
					lines: [],
				},
				interval: {
					intervalMs: 1000,
					lines: [],
				},
			},
			top: {
				...constantConditions,
				...baseConfig.items.workshop,
				uid: "top",
				lines: [
					{
						...baseConfig.items.workshop!.lines[0],
						uid: "line:restore",
						outcome: [
							{
								...constantOutcomeConditions,
								roll: [
									{
										type: "guaranteed",
										outcome: [
											{
												type: "restore",
												...constantOutcomeConditions,
											},
										],
									},
								],
							},
						],
					},
				],
			},
		},
	});
	const base = runtimeFn(2);
	const runtime = {
		...base,
		items: [
			{
				...base.items[0]!,
				item: wakeConfig.items.workshop!,
				location: {
					scope: "stack",
					ownerItemId: "owner:1",
				},
				schedule: {
					remainingDurationMs: 1000,
					remainingIntervalMs: 1000,
					pulseSequence: 0,
				},
			},
			{
				...base.items[1]!,
				item: wakeConfig.items.top!,
			},
		],
		jobs: [
			jobFn(0, 0),
			{
				...jobFn(1, 0),
				lineUid: "line:restore",
			},
		],
	} satisfies RuntimeSchema.Type;
	const result = Effect.runSync(
		Effect.gen(function* () {
			const restored = yield* advanceRuntimeStepFx(runtime);
			return {
				restored,
				continued: yield* advanceRuntimeStepFx(restored.runtime),
			};
		}).pipe(
			useGameFx({
				config: wakeConfig,
			}),
		),
	);

	expect(result.restored.runtime.jobs).toEqual([
		jobFn(0, 0),
	]);
	expect(result.restored.runtime.items.find((item) => item.id === "owner:0")?.location).toEqual(
		base.items[1]!.location,
	);
	expect(result.restored.runtime.items.find((item) => item.id === "owner:0")?.schedule).toEqual(
		runtime.items[0]!.schedule,
	);
	expect(result.continued.runtime.jobs).toEqual([]);
	expect(result.continued.runtime.items.find((item) => item.id === "owner:0")?.schedule).toEqual({
		remainingDurationMs: 900,
		remainingIntervalMs: 900,
		pulseSequence: 0,
	});
});
