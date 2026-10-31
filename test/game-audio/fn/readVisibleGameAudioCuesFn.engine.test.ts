import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import {
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it } from "vitest";

import { readVisibleGameAudioCuesFn } from "~/game-audio/fn/readVisibleGameAudioCuesFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import {
	createConfigFn,
	readFx,
	spawnFx,
} from "~test/outcome/fx/MoveOutcome.transport.test/fixture";
import { useGameFx } from "~test/support/useGameFx";

it("keeps each completion at its event-time Space after portal transport and owner removal", () => {
	const base = createConfigFn(
		{
			type: "space",
			spaceUid: "remote",
		},
		2,
	);
	const config = GameConfigSchema.parse({
		...base,
		start: {
			...base.start,
			currentSpaceUid: "remote",
		},
		items: {
			...base.items,
			owner: {
				...base.items.owner,
				ui: "default",
				lines: [
					base.items.owner.lines[0],
					{
						...constantLineConditions,
						uid: "work",
						title: "Work",
						outcome: [
							{
								...constantOutcomeConditions,
								roll: [
									{
										type: "guaranteed",
										outcome: [
											{
												type: "remove",
												...constantOutcomeConditions,
											},
										],
									},
								],
							},
						],
						input: [
							{
								type: "units",
								query: {
									distance: "self",
									selector: {
										type: "item",
										itemUid: "owner",
									},
								},
								units: {
									from: "self",
									cost: 1,
								},
							},
						],
					},
				],
				production: {
					maxQueueSize: 2,
					lines: [
						{
							uid: base.items.owner.lines[0].uid,
							lineUid: base.items.owner.lines[0].uid,
							runtimeMs: 0,
							default: false,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
						},
						{
							uid: "work",
							lineUid: "work",
							runtimeMs: 100,
							default: false,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
						},
					],
				},
				units: {
					amount: 1,
					lines: [],
				},
			},
		},
	});
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* spawnFx("moving", "owner", 0);
			yield* spawnFx("receiver", "portal", 1);
			yield* enqueueLineFx({
				ownerItemId: "moving",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "run",
				}),
			});
			yield* enqueueLineFx({
				ownerItemId: "moving",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "work",
				}),
			});
			const before = yield* readFx;
			// One published transition deliberately spans both fixed steps.
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 200,
			});
			return {
				before,
				after: yield* readFx,
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(result.after.sequence).toBe(result.before.sequence + 1);
	expect(result.after.runtime.currentSpace).toBe(
		readSpaceInstanceIdFn({
			spaceUid: "remote",
		}),
	);
	expect(result.after.runtime.items.some((item) => item.id === "moving")).toBe(false);
	const completions = result.after.events.filter((event) => event.type === "job:completed");
	expect(
		completions.map(({ executionUid, space }) => ({
			executionUid,
			space,
		})),
	).toEqual([
		{
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: "run",
			}),
			space: readSpaceInstanceIdFn({
				spaceUid: "initial",
			}),
		},
		{
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: "work",
			}),
			space: readSpaceInstanceIdFn({
				spaceUid: "remote",
			}),
		},
	]);
	// Reversing endpoint lookup order would incorrectly bring the earlier completion into Space 1.
	expect(
		readVisibleGameAudioCuesFn(
			{
				...result.after,
				runtime: {
					...result.after.runtime,
					currentSpace: readSpaceInstanceIdFn({
						spaceUid: "initial",
					}),
				},
			},
			new Map(Object.entries(config.items)),
		).filter((cue) => cue.event === "job:completed"),
	).toEqual([
		{
			event: "job:completed",
			strength: 2,
		},
	]);
	expect(
		readVisibleGameAudioCuesFn(result.after, new Map(Object.entries(config.items))).some(
			(cue) => cue.event === "job:completed",
		),
	).toBe(true);
});
