import { Effect } from "effect";
import { expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import {
	createConfigFn,
	spawnFx,
	readFx,
	saveFx,
} from "~test/outcome/fx/MoveOutcome.transport.test/fixture";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { readVisibleGameAudioCuesFn } from "~/game-audio/fn/readVisibleGameAudioCuesFn";

it.each([
	{
		afterTransport: false,
		removeOwner: false,
	},
	{
		afterTransport: true,
		removeOwner: false,
	},
	{
		afterTransport: true,
		removeOwner: true,
	},
])(
	"keeps completion at its event-time Space across a real portal Move (later work: $afterTransport, removed: $removeOwner)",
	({ afterTransport, removeOwner }) => {
		const base = createConfigFn(1, 2);
		const config = GameConfigSchema.parse({
			...base,
			start: {
				...base.start,
				currentSpace: 1,
			},
			items: {
				...base.items,
				owner: {
					...base.items.owner,
					ui: "default",
					units: removeOwner
						? {
								amount: 1,
							}
						: undefined,
					maxQueueSize: 2,
					lines: [
						base.items.owner.lines[0],
						{
							uid: "work",
							title: "Work",
							runtimeMs: 100,
							input: removeOwner
								? [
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
									]
								: [],
							rules: [],
						},
					],
				},
			},
		});
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnFx("moving", "owner", 0);
				yield* spawnFx("receiver", "portal", 1);
				yield* enqueueLineFx({
					ownerItemId: "moving",
					lineUid: "run",
				});
				if (afterTransport)
					yield* enqueueLineFx({
						ownerItemId: "moving",
						lineUid: "work",
					});
				const before = yield* readFx;
				// One published transition deliberately spans both fixed steps.
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 200,
				});
				return {
					before,
					after: yield* readFx,
					saved: yield* saveFx,
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(result.after.sequence).toBe(result.before.sequence + 1);
		expect(result.after.runtime.currentSpace).toBe(1);
		const moved = result.after.runtime.items.find((item) => item.id === "moving");
		if (removeOwner) {
			expect(moved).toBeUndefined();
			expect(result.saved.items.find((item) => item.id === "moving")).toBeUndefined();
		} else {
			expect(moved?.location).toMatchObject({
				scope: "board",
				space: 1,
			});
			expect(result.saved.items.find((item) => item.id === "moving")?.location).toEqual(
				moved?.location,
			);
		}
		const completions = result.after.events.filter((event) => event.type === "job:completed");
		expect(
			completions.map(({ lineUid, space }) => ({
				lineUid,
				space,
			})),
		).toEqual(
			afterTransport
				? [
						{
							lineUid: "run",
							space: 0,
						},
						{
							lineUid: "work",
							space: 1,
						},
					]
				: [
						{
							lineUid: "run",
							space: 0,
						},
					],
		);
		// Reversing endpoint lookup order would incorrectly bring the earlier completion into Space 1.
		expect(
			readVisibleGameAudioCuesFn(
				{
					...result.after,
					runtime: {
						...result.after.runtime,
						currentSpace: 0,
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
		for (const event of result.after.events)
			expect(GameEventSchema.safeParse(event).error).toBeUndefined();
		expect(
			readVisibleGameAudioCuesFn(result.after, new Map(Object.entries(config.items))).some(
				(cue) => cue.event === "job:completed",
			),
		).toBe(afterTransport);
	},
);
