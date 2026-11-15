import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { SettlementTestUids as S } from "~test/outcome/fx/OutcomeSettlement.test/fixture";
import { Effect } from "effect";
import { expect, it } from "vitest";

import { readVisibleGameAudioCuesFn } from "~/game-audio/fn/readVisibleGameAudioCuesFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { replayRuntimeStepsFx } from "~/game-tick/fx/replayRuntimeStepsFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { startLineRuntimeFx } from "~/production-job/fx/startLineRuntimeFx";
import {
	createConfigFn,
	readFx,
	spawnFx,
	TransportTestUids as T,
} from "~test/outcome/fx/MoveOutcome.transport.test/fixture";
import { useGameFx } from "~test/support/useGameFx";

const workProductionUid = 701;

it("keeps each completion at its event-time Space after portal transport and owner removal", () => {
	const base = createConfigFn(
		{
			type: "space",
			spaceUid: S.remote,
		},
		2,
	);
	const movementProduction = base.items[S.owner].production?.lines[0];
	if (movementProduction === undefined) throw new Error("Missing movement Production fixture.");
	const config = GameConfigSchema.parse({
		...base,
		start: {
			...base.start,
			currentSpaceUid: S.remote,
			initialSpaceUids: [
				S.initial,
				S.remote,
			],
		},
		items: {
			...base.items,
			[S.owner]: {
				...base.items[S.owner],
				ui: "production",

				production: {
					lines: [
						{
							...movementProduction,
							uid: movementProduction.uid,
							runtimeMs: 0,
							ui: "default",
						},
						{
							uid: workProductionUid,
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
							runtimeMs: 100,
							ui: "default",
						},
					],
				},
			},
		},
	});
	const result = Effect.runSync(
		Effect.gen(function* () {
			const moving = yield* spawnFx(S.owner, 0);
			yield* spawnFx(T.portal, 1);
			const before = yield* readFx;
			const initialSpace = readSpaceInstanceIdFn({
				spaces: before.runtime.spaces,
				spaceUid: S.initial,
			});
			const remoteSpace = readSpaceInstanceIdFn({
				spaces: before.runtime.spaces,
				spaceUid: S.remote,
			});
			if (initialSpace === undefined || remoteSpace === undefined)
				throw new Error("Expected both explicit startup Spaces.");
			// One explicit engine transaction retains event-time origins across both deferred completions.
			yield* modifyRuntimeFx((runtime) =>
				Effect.gen(function* () {
					const transported = yield* startLineRuntimeFx({
						ownerItemId: moving.id,
						productionUid: S.run,
						runtime,
					});
					const arrived = yield* replayRuntimeStepsFx({
						runtime: transported.runtime,
						elapsedMs: SimulationStepMs,
					});
					const working = yield* startLineRuntimeFx({
						ownerItemId: moving.id,
						productionUid: workProductionUid,
						runtime: arrived.runtime,
					});
					const completed = yield* replayRuntimeStepsFx({
						runtime: working.runtime,
						elapsedMs: 3 * SimulationStepMs,
					});
					return [
						undefined,
						completed.runtime,
						[
							...transported.facts,
							...arrived.facts,
							...working.facts,
							...completed.facts,
						],
					] as const;
				}),
			);
			return {
				before,
				moving,
				initialSpace,
				remoteSpace,
				after: yield* readFx,
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(result.after.sequence).toBe(result.before.sequence + 1);
	expect(result.after.runtime.currentSpace).toBe(result.remoteSpace);
	expect(result.after.runtime.items.some((item) => item.id === result.moving.id)).toBe(false);
	const completions = result.after.events.filter((event) => event.type === "job:completed");
	expect(
		completions.map(({ productionUid, space }) => ({
			productionUid,
			space,
		})),
	).toEqual([
		{
			productionUid: S.run,
			space: result.initialSpace,
		},
		{
			productionUid: workProductionUid,
			space: result.remoteSpace,
		},
	]);
	// Reversing endpoint lookup order would incorrectly bring the earlier completion into Space 1.
	expect(
		readVisibleGameAudioCuesFn({
			...result.after,
			runtime: {
				...result.after.runtime,
				currentSpace: result.initialSpace,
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
