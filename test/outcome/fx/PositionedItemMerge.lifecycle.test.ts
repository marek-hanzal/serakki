import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { constantLineConditions } from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { enqueueLineFx } from "~/line-execution/fx/enqueueLineFx";
import { cancelItemJobFx } from "~/line-execution/fx/cancelItemJobFx";
import { LineSchema } from "~/production-line/schema/LineSchema";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import {
	configFn,
	dropFn,
	applyFx,
	spawnFx,
	replaceRule,
	tableFn,
} from "./PositionedItemMerge.test/fixture";

it("keeps a merge-blocked completion ready while independent work finishes, then retries after target idle", () => {
	const base = configFn();
	const send = LineSchema.parse({
		...constantLineConditions,
		uid: "send",
		title: "Send",
		input: [],
		outcome: tableFn([
			dropFn(),
		]),
	});
	const work = LineSchema.parse({
		...constantLineConditions,
		uid: "work",
		title: "Work",
		input: [],
	});
	const independent = LineSchema.parse({
		...constantLineConditions,
		...send,
		uid: "independent",
		outcome: tableFn([
			{
				...dropFn(),
				position: undefined,
				spaceUid: "home",
				itemUid: "output",
			},
		]),
	});
	const config = GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			source: {
				...base.items.source,
				lines: [
					send,
				],
				production: {
					maxQueueSize: 1,
					lines: [
						{
							uid: "send",
							lineUid: "send",
							runtimeMs: 0,
							default: false,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
						},
					],
				},
			},
			target: {
				...base.items.target,
				lines: [
					work,
				],
				production: {
					maxQueueSize: 1,
					lines: [
						{
							uid: "work",
							lineUid: "work",
							runtimeMs: 1000,
							default: false,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
						},
					],
				},
			},
			blocker: {
				...base.items.blocker,
				lines: [
					independent,
				],
				production: {
					maxQueueSize: 1,
					lines: [
						{
							uid: "independent",
							lineUid: "independent",
							runtimeMs: 0,
							default: false,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
						},
					],
				},
			},
		},
	});
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* spawnFx(
				"sender",
				"source",
				0,
				readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
			);
			yield* spawnFx(
				"independent",
				"blocker",
				2,
				readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
			);
			yield* spawnFx("target", "target", 1);
			for (const [ownerItemId, lineUid] of [
				[
					"target",
					"work",
				],
				[
					"sender",
					"send",
				],
				[
					"independent",
					"independent",
				],
			])
				yield* enqueueLineFx({
					ownerItemId,
					executionUid: readLineExecutionUidFn({
						type: "production",
						uid: lineUid,
					}),
				});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const store = yield* CommittedTransitionsFx;
			const blocked = yield* store.read;
			const job = blocked.runtime.jobs.find(
				(candidate) => candidate.ownerItemId === "target",
			);
			if (job === undefined) throw new Error("Target work must still be active.");
			yield* cancelItemJobFx({
				ownerItemId: "target",
				jobId: job.id,
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			return {
				blocked,
				completed: yield* store.read,
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(
		result.blocked.runtime.jobs.find((job) => job.ownerItemId === "sender")?.remainingMs,
	).toBe(0);
	expect(result.blocked.runtime.jobs.some((job) => job.ownerItemId === "independent")).toBe(
		false,
	);
	expect(result.blocked.runtime.items.find((item) => item.item.uid === "output")).toBeDefined();
	expect(result.blocked.runtime.items.find((item) => item.id === "target")?.item.uid).toBe(
		"target",
	);
	expect(
		result.blocked.runtime.items.filter(
			(item) =>
				item.location.scope === "board" &&
				item.location.space ===
					readSpaceInstanceIdFn({
						spaceUid: "remote",
					}),
		),
	).toHaveLength(1);
	expect(result.blocked.events.some((event) => event.type === "item:merged")).toBe(false);
	expect(result.completed.runtime.jobs).toEqual([]);
	expect(result.completed.runtime.items.find((item) => item.id === "target")?.item.uid).toBe(
		"result",
	);
	expect(result.completed.events).toContainEqual(
		expect.objectContaining({
			type: "item:merged",
			via: "placement",
		}),
	);
});

it.each([
	"units",
	"previous",
	"transport",
] as const)("rolls back placement on matched %s rejection", (mode) => {
	const base = configFn(
		mode === "units"
			? {
					target: replaceRule.target,
					action: "consume",
					effect: "spend",
				}
			: replaceRule,
		2,
	);
	const config = GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			target:
				mode === "units"
					? base.items.target
					: {
							...base.items.target,
							merge: [
								{
									action: "space",
									effect: "keep",
									space:
										mode === "previous"
											? "previous"
											: {
													type: "space",
													spaceUid: "room-2",
												},
								},
							],
						},
		},
	});
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* spawnFx("target", "target", 1);
			if (mode === "transport") {
				yield* spawnFx(
					"full-a",
					"blocker",
					0,
					readSpaceInstanceIdFn({
						spaceUid: "room-2",
					}),
				);
				yield* spawnFx(
					"full-b",
					"blocker",
					1,
					readSpaceInstanceIdFn({
						spaceUid: "room-2",
					}),
				);
			}
			const store = yield* CommittedTransitionsFx;
			const before = yield* store.read;
			const rejection = yield* applyFx([
				{
					...dropFn(),
					itemUid: mode === "units" ? "source" : "output",
				},
			]).pipe(Effect.result);
			expect(yield* store.read).toBe(before);
			return rejection;
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(result).toMatchObject({
		_tag: "Failure",
		failure: {
			_tag: "ItemOutcomeMergeUnavailableError",
			cause: {
				_tag: {
					units: "ItemUnitsUnavailableError",
					previous: "PreviousSpaceUnavailableError",
					transport: "MergeTransportUnavailableError",
				}[mode],
			},
		},
	});
});

it.each([
	"use",
	"spend",
] as const)("retains the fresh source's canonical Units through %s", (action) => {
	const base = configFn({
		...replaceRule,
		action,
	});
	const config = GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			source: {
				...base.items.source,
				units: {
					amount: 3,
					lines: [],
				},
			},
		},
	});
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* spawnFx("target", "target", 1);
			yield* applyFx();
			return yield* (yield* CommittedTransitionsFx).read;
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	const source = result.runtime.items.find((item) => item.item.uid === "source");
	expect(source).toBeDefined();
	expect(source?.remainingUnits ?? source?.item.units?.amount).toBe(action === "spend" ? 2 : 3);
	expect(source?.mergeSequence).toBe(1);
	expect(result.runtime.items.find((item) => item.id === "target")?.item.uid).toBe("result");
});
