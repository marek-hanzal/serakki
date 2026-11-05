import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import {
	constantConditions,
	constantLineConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { LineSchema } from "~/production-line/schema/LineSchema";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import {
	configFn,
	dropFn,
	applyFx,
	spawnFx,
	replaceRule,
	tableFn,
} from "./PositionedItemInteraction.test/fixture";

it("hard-replaces a working target through ordinary cleanup while independent work finishes in the same step", () => {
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
				destination: {
					type: "space",
					spaceUid: "home",
				},
				itemUid: "output",
			},
		]),
	});
	const config = GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			source: {
				...constantConditions,
				...base.items.source,
				lines: [
					...base.items.source.lines,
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
				...constantConditions,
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
				...constantConditions,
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
			yield* startLineFx({
				ownerItemId: "target",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "work",
				}),
			});
			for (const [ownerItemId, lineUid] of [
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
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: lineUid,
					}),
				});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const store = yield* CommittedTransitionsFx;
			return yield* store.read;
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(result.runtime.jobs).toEqual([]);
	expect(result.runtime.items.some(({ id }) => id === "target")).toBe(false);
	expect(result.runtime.items.find(({ item }) => item.uid === "result")).toBeDefined();
	expect(result.runtime.items.find(({ item }) => item.uid === "output")).toBeDefined();
	expect(result.events).toContainEqual(
		expect.objectContaining({
			type: "job:aborted",
			ownerItemId: "target",
			reason: "owner-removed",
		}),
	);
	expect(result.events).toContainEqual(
		expect.objectContaining({
			type: "item:interacted",
			via: "placement",
		}),
	);
});

it.each([
	"previous",
	"transport",
] as const)("rolls back placement on matched %s rejection", (mode) => {
	const base = configFn(replaceRule, 2);
	const config = GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			target: {
				...constantConditions,
				...base.items.target,
				interactions: [
					{
						uid: "interaction:3d49f4c410e4366d237b9c8e",
						on: "receive" as const,
						selector: {
							type: "any",
						},
						dragged: [
							{
								lineUid: "interaction-line:3d49f4c410e4366d237b9c8e:dragged",
								weight: 1,
							},
						],
					},
				],
				lines: [
					{
						uid: "interaction-line:3d49f4c410e4366d237b9c8e:dragged",
						title: "dragged Apply/Receive",
						enable: "condition:always",
						disable: "condition:never",
						input: [],
						outcome: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									weight: 1,
									enable: "condition:always",
									disable: "condition:never",
									roll: [
										{
											chance: 1,
											outcome: [
												{
													type: "item",
													subject: "self",
													placement: "drop",
													destination:
														mode === "previous"
															? "previous"
															: {
																	type: "space",
																	spaceUid: "room-2",
																},
													enable: "condition:always",
													disable: "condition:never",
												},
											],
										},
									],
								},
							],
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
					itemUid: "output",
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
			_tag: "ItemOutcomeInteractionUnavailableError",
			cause: {
				_tag: {
					previous: "DropDestinationUnavailableError",
					transport: "DropDestinationUnavailableError",
				}[mode],
			},
		},
	});
});
