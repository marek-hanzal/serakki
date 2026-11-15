import { Effect } from "effect";
import { QueueTestUids as U } from "./readGameBoardActorsFx.queue.test/fixture";
import { expect, it } from "vitest";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { readItemLineControlEnabledFx } from "~/item-detail/fx/readItemLineControlEnabledFx";
import { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import { readGameDetailViewFx } from "~/game-view/fx/readGameDetailViewFx";
import { followGameDetailSubjectFn } from "~/game-view/fn/followGameDetailSubjectFn";
import {
	producer,
	config,
	owner,
	runtime,
	createPaidDetailFixtureFn,
	DetailViewTestUids as D,
} from "./readGameDetailViewFx.test/fixture";

it("projects fixed duration and accepted Stop and Clear independently of new input readiness", () => {
	const fixture = createPaidDetailFixtureFn();
	const projectFn = (runtime: typeof fixture.accepted) =>
		Effect.runSync(
			readGameDetailViewFx({
				runtime,
				watchId: 3,
				subject: {
					kind: "instance",
					itemId: owner.id,
				},
			}).pipe(Effect.provideService(GameConfigFx, fixture.config)),
		);
	expect(projectFn(fixture.accepted).lines[0]?.runtimeMs).toBe(2000);
	const detail = projectFn(fixture.accepted);
	expect(detail.lines[0]).toMatchObject({
		runtimeMs: 2000,
		materialVisualAvailable: false,
		playReady: false,
		controls: {
			canCancel: true,
		},
		work: {
			jobId: runtime.jobs[0]!.id,
			durationMs: 2000,
			remainingMs: 1200,
		},
		inputs: [
			{
				availableQuantity: undefined,
				paid: true,
				ready: true,
			},
		],
	});
	const hiddenPaid = projectFn({
		...fixture.accepted,
		items: fixture.accepted.items.map((item) => ({
			...item,
			item: {
				...item.item,
				ui: "action" as const,
				production: {
					lines:
						item.item.production?.lines.filter((line) => line.uid === D.hiddenAction) ??
						[],
				},
			},
		})),
		jobs: fixture.accepted.jobs.map((job) => ({
			...job,
			productionUid: D.hiddenAction,
		})),
	});
	expect(hiddenPaid.actionLine?.inputs).toMatchObject([
		{
			paid: true,
			ready: true,
			availableQuantity: undefined,
		},
	]);
	expect(hiddenPaid.lines).toEqual([]);
	expect(hiddenPaid.actionLine?.work).toEqual({
		status: "idle",
		jobId: undefined,
		remainingMs: undefined,
		durationMs: undefined,
	});
	expect(hiddenPaid.actionLine?.controls.canCancel).toBe(false);
	expect(hiddenPaid.actionLine?.materialVisualAvailable).toBe(false);
	expect(hiddenPaid.activeJob?.jobId).toBe(runtime.jobs[0]!.id);
	expect(hiddenPaid.canMake).toBe(false);
	expect(GameViewSchema.shape.detail.parse(structuredClone(detail))).toEqual(detail);
	const startClosed = {
		...fixture.accepted,
		items: fixture.accepted.items.map((item) => ({
			...item,
			item: {
				...item.item,
				production: {
					...item.item.production!,
					lines: item.item.production!.lines.map((line) => ({
						...line,
						available: U.nighttime,
						runWhile: U.daytime,
					})),
				},
			},
		})),
	};
	const paidLine = projectFn(startClosed).lines.find((line) => line.productionUid === D.firstUse);
	expect(paidLine).toMatchObject({
		enabled: true,
		playReady: false,
		blockingHint: undefined,
		controls: {
			canCancel: true,
		},
		work: {
			status: "running",
		},
	});
	const ready = {
		...startClosed,
		jobs: startClosed.jobs.map((job) => ({
			...job,
			remainingMs: 0,
		})),
	};
	expect(
		projectFn(ready).lines.find((line) => line.productionUid === D.firstUse)?.work.status,
	).toBe("awaiting-outcome");
	expect(
		projectFn({
			...ready,
			time: 0,
		}).lines.find((line) => line.productionUid === D.firstUse),
	).toMatchObject({
		enabled: false,
		controls: {
			canCancel: false,
		},
		work: {
			status: "paused",
			jobId: runtime.jobs[0]!.id,
			remainingMs: 0,
		},
	});
	expect(
		projectFn({
			...startClosed,
			jobs: [],
		}).lines.every((line) => !line.enabled),
	).toBe(true);
	expect(
		Effect.runSync(
			readItemLineControlEnabledFx({
				ownerItemId: owner.id,
				productionUid: D.firstUse,
				jobId: runtime.jobs[0]!.id,
			}).pipe(
				Effect.provideService(RuntimeFx, {
					read: Effect.succeed(startClosed),
				}),
				Effect.provideService(GameConfigFx, fixture.config),
			),
		),
	).toBe(true);
});

it("keeps the watch on a same-identity transformation and projects its new definition", () => {
	const transformed = RuntimeItemSchema.parse({
		...owner,
		revision: 12,
		item: config.itemById.get(U.supply),
		counters: undefined,
		schedule: undefined,
	});
	const transition = CommittedTransitionSchema.parse({
		random: [
			1,
			2,
			3,
			4,
		],
		sequence: 4,
		previousRuntime: runtime,
		runtime: {
			...runtime,
			items: [
				transformed,
			],
			jobs: [],
		},
		events: [],
	});
	const subject = {
		kind: "instance",
		itemId: owner.id,
	} as const;
	expect(
		followGameDetailSubjectFn({
			subject,
			transition,
		}),
	).toBe(subject);
	const detail = Effect.runSync(
		readGameDetailViewFx({
			runtime: transition.runtime,
			watchId: 4,
			subject,
		}).pipe(Effect.provideService(GameConfigFx, config)),
	);
	expect(detail.target).toEqual({
		kind: "live",
		itemId: owner.id,
		itemUid: U.supply,
		location: owner.location,
	});
	expect(detail.lines).toEqual([]);
	expect(detail.counters).toEqual([]);
});

it("projects independently owned recipes and paid material from one snapshot", () => {
	const detail = Effect.runSync(
		readGameDetailViewFx({
			runtime,
			watchId: 7,
			subject: {
				kind: "instance",
				itemId: owner.id,
			},
		}).pipe(Effect.provideService(GameConfigFx, config)),
	);
	expect(
		detail.lines.map(({ productionUid, runtimeMs }) => [
			productionUid,
			runtimeMs,
		]),
	).toEqual([
		[
			D.firstUse,
			2000,
		],
		[
			D.secondUse,
			3000,
		],
	]);
	expect(detail.lines[0]?.productionUid).not.toBe(detail.lines[1]?.productionUid);
	expect(detail.actionLine).toBeNull();
	expect(detail.lines[0]?.work).toMatchObject({
		jobId: runtime.jobs[0]!.id,
		remainingMs: 1200,
		durationMs: 2000,
	});
	expect(detail.lines[0]?.inputs).toMatchObject([
		{
			inputIndex: 0,
			paid: true,
			ready: true,
		},
	]);
	expect(detail.counters).toEqual([
		{
			uid: D.energy,
			value: 3.25,
			min: 0,
			max: 10,
		},
	]);
	// The remote value must survive a clone and strict admission without host resources or execution plans.
	expect(GameViewSchema.shape.detail.parse(structuredClone(detail))).toEqual(detail);
});

it("keeps hidden Production gate admission in availability then Run while order", () => {
	const projectFn = (available?: number) =>
		Effect.runSync(
			readGameDetailViewFx({
				runtime: {
					...runtime,
					items: [
						{
							...owner,
							item: {
								...producer,
								production: {
									lines:
										producer.production?.lines
											.filter((line) => line.uid === D.hiddenAction)
											.map((line) => ({
												...line,
												available,
												runWhile: D.missingRunWhile,
											})) ?? [],
								},
							},
						},
					],
				},
				watchId: 7,
				subject: {
					kind: "instance",
					itemId: owner.id,
				},
			}).pipe(Effect.provideService(GameConfigFx, config), Effect.result),
		);
	expect(projectFn(D.missingAvailable)).toMatchObject({
		failure: {
			_tag: "ConditionEvaluationError",
			conditionUid: D.missingAvailable,
			reason: "missing-condition",
		},
	});
	expect(projectFn()).toMatchObject({
		failure: {
			_tag: "ConditionEvaluationError",
			conditionUid: D.missingRunWhile,
			reason: "missing-condition",
		},
	});
});

it("follows replacements between publications and keeps the exact terminal subject without live controls", () => {
	const replacement = RuntimeItemSchema.parse({
		...owner,
		id: 10,
		revision: 11,
	});
	const nextRuntime = {
		...runtime,
		items: [
			replacement,
		],
		jobs: [],
	};
	const replaced = CommittedTransitionSchema.parse({
		random: [
			1,
			2,
			3,
			4,
		],
		sequence: 11,
		previousRuntime: runtime,
		runtime: nextRuntime,
		events: [
			{
				type: "item:removed",
				snapshot: owner,
			},
		],
	});
	const followed = followGameDetailSubjectFn({
		subject: {
			kind: "instance",
			itemId: owner.id,
		},
		transition: replaced,
	});
	expect(followed).toEqual({
		kind: "instance",
		itemId: replacement.id,
	});
	const terminal = RuntimeItemSchema.parse({
		...replacement,
		schedule: {
			[D.phase]: {
				remainingMs: 100,
			},
		},
		counters: {
			[D.energy]: {
				min: 0,
				max: 10,
				value: 1.5,
			},
		},
	});
	const emptyRuntime = {
		...nextRuntime,
		items: [],
	};
	const removed = CommittedTransitionSchema.parse({
		random: [
			1,
			2,
			3,
			4,
		],
		sequence: 12,
		previousRuntime: nextRuntime,
		runtime: emptyRuntime,
		events: [
			{
				type: "item:removed",
				snapshot: terminal,
			},
		],
	});
	const retained = followGameDetailSubjectFn({
		subject: followed,
		transition: removed,
	});
	if (retained.kind !== "removed") throw new Error("Expected a retained terminal subject.");
	expect(retained.snapshot).toBe(
		removed.events[0]?.type === "item:removed" ? removed.events[0].snapshot : undefined,
	);
	const detail = Effect.runSync(
		readGameDetailViewFx({
			runtime: emptyRuntime,
			watchId: 7,
			subject: retained,
		}).pipe(Effect.provideService(GameConfigFx, config)),
	);
	expect(detail.target).toEqual({
		kind: "removed",
		itemId: replacement.id,
		itemUid: producer.uid,
		removedAtSequence: 12,
	});
	expect(detail.counters).toEqual([
		{
			uid: D.energy,
			value: 1.5,
			min: 0,
			max: 10,
		},
	]);
	expect(detail.canMake).toBe(false);
	expect(
		detail.lines.every((line) => !line.enabled && !line.controls.canCancel && !line.playReady),
	).toBe(true);
	expect(
		followGameDetailSubjectFn({
			subject: retained,
			transition: replaced,
		}),
	).toBe(retained);
});
