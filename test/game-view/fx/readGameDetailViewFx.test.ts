import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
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
	createInfluencedDetailFixtureFn,
} from "./readGameDetailViewFx.test/fixture";

it("keeps accepted Stop and Clear projected when a later Influence rejects new work duration", () => {
	const fixture = createInfluencedDetailFixtureFn();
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
	const detail = projectFn(fixture.overflowed);
	expect(detail.lines[0]).toMatchObject({
		runtimeMs: null,
		queueReady: false,
		playReady: false,
		controls: {
			canCancel: true,
			canClear: true,
			canRemoveLast: true,
		},
		work: {
			jobId: "accepted-job",
			durationMs: 5000,
			remainingMs: 1200,
			queuedCount: 1,
		},
		inputs: [
			{
				type: "materials",
				committed: true,
				filled: 1,
			},
			{
				type: "counter",
				paid: true,
			},
		],
	});
	expect(GameViewSchema.shape.detail.parse(structuredClone(detail))).toEqual(detail);
});

it("keeps the watch on a same-identity transformation and projects its new definition", () => {
	const transformed = RuntimeItemSchema.parse({
		...owner,
		revision: "transformed",
		item: config.itemById.get("supply"),
		counters: undefined,
		schedule: undefined,
	});
	const transition = CommittedTransitionSchema.parse({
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
		itemUid: "supply",
	});
	expect(detail.lines).toEqual([]);
	expect(detail.counters).toEqual([]);
});

it("projects independently owned recipes, a hidden Default and paid material from one snapshot", () => {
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
		detail.lines.map(({ productionUid, lineUid, runtimeMs }) => [
			productionUid,
			lineUid,
			runtimeMs,
		]),
	).toEqual([
		[
			"first-use",
			"material:first-use",
			2000,
		],
		[
			"second-use",
			"material:second-use",
			3000,
		],
	]);
	expect(detail.lines[0]?.executionUid).not.toBe(detail.lines[1]?.executionUid);
	expect(detail.lines[1]?.inputs[1]).toEqual({
		type: "counter",
		inputIndex: 1,
		available: 3.25,
		ready: true,
		paid: false,
	});
	expect(detail.defaultLine).toMatchObject({
		productionUid: "hidden-default",
		lineUid: "material:hidden-default",
		enabled: false,
		queueReady: false,
		playReady: false,
		controls: {
			canSelectDefault: false,
			canCancel: false,
			canClear: false,
			canRemoveLast: false,
		},
	});
	expect(detail.lines[0]?.work).toMatchObject({
		jobId: "accepted-job",
		remainingMs: 1200,
		durationMs: 2000,
	});
	expect(detail.lines[0]?.inputs).toMatchObject([
		{
			type: "materials",
			inputIndex: 0,
			filled: 1,
			committed: true,
			canWithdraw: false,
			canAutofill: false,
		},
		{
			type: "counter",
			inputIndex: 1,
			ready: true,
			paid: true,
		},
	]);
	expect(detail.counters).toEqual([
		{
			uid: "energy",
			value: 3.25,
			min: 0,
			max: 4,
		},
	]);
	// The remote value must survive a clone and strict admission without host resources or execution plans.
	expect(GameViewSchema.shape.detail.parse(structuredClone(detail))).toEqual(detail);
});

it("follows replacements between publications and keeps the exact terminal subject without live controls", () => {
	const replacement = RuntimeItemSchema.parse({
		...owner,
		id: "replacement",
		revision: "replacement-revision",
	});
	const nextRuntime = {
		...runtime,
		items: [
			replacement,
		],
		jobs: [],
	};
	const replaced = CommittedTransitionSchema.parse({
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
			remainingDurationMs: 0,
		},
		counters: {
			energy: {
				value: 1.5,
				min: 0,
				max: 2,
			},
		},
	});
	const emptyRuntime = {
		...nextRuntime,
		items: [],
	};
	const removed = CommittedTransitionSchema.parse({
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
			uid: "energy",
			value: 1.5,
			min: 0,
			max: 2,
		},
	]);
	expect(detail.lifetime?.remainingMs).toBe(0);
	expect(detail.canMake).toBe(false);
	expect(
		detail.lines.every(
			(line) =>
				!line.enabled &&
				!line.controls.canCancel &&
				!line.controls.canClear &&
				!line.queueReady,
		),
	).toBe(true);
	expect(
		followGameDetailSubjectFn({
			subject: retained,
			transition: replaced,
		}),
	).toBe(retained);
});
