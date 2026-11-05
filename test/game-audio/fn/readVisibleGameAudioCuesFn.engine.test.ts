import { BackgroundSimulationWindowMs } from "~/game-tick/constant/BackgroundSimulationWindowMs";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { timeConditions } from "~test/condition/support/timeConditions";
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
	const movementProduction = base.items.owner.production?.lines[0];
	if (movementProduction === undefined) throw new Error("Missing movement Production fixture.");
	const config = GameConfigSchema.parse({
		...base,
		start: {
			...base.start,
			currentSpaceUid: "remote",
		},
		items: {
			...base.items,
			owner: {
				...timeConditions,
				...base.items.owner,
				ui: "production",
				lines: [],
				production: {
					maxQueueSize: 2,
					lines: [
						{
							uid: movementProduction.uid,
							line: movementProduction.line,
							runtimeMs: 0,
							default: false,
							ui: "default",
						},
						{
							uid: "work",
							line: {
								uid: "work",
								title: "Work",
								outcome: {
									type: "roll-set",
									sets: [
										{
											type: "roll",
											roll: [
												{
													chance: 1,
													outcome: [
														{
															type: "remove",
														},
													],
												},
											],
										},
									],
								},
								input: [],
							},
							runtimeMs: 100,
							default: false,
							ui: "default",
						},
					],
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
			// One publication spans instant transport, timed admission and timed completion.
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 3 * BackgroundSimulationWindowMs,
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
		readVisibleGameAudioCuesFn({
			...result.after,
			runtime: {
				...result.after.runtime,
				currentSpace: readSpaceInstanceIdFn({
					spaceUid: "initial",
				}),
			},
		}).filter((cue) => cue.event === "job:completed"),
	).toEqual([
		{
			event: "job:completed",
			strength: 2,
		},
	]);
	expect(
		readVisibleGameAudioCuesFn(result.after).some((cue) => cue.event === "job:completed"),
	).toBe(true);
});
