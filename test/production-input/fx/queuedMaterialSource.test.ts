import { timeConditions } from "~test/condition/support/timeConditions";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { Effect } from "effect";
import { expect, it } from "vitest";

import {
	inputRuntimeTestConfig,
	sourceLocation,
} from "~test/production-input/support/inputRuntimeTestConfig";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { clearItemJobQueueFx } from "~/production-job/fx/clearItemJobQueueFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { setLineSelectionFx } from "~/production-job/fx/setLineSelectionFx";

it("keeps queued material identities intact, uses idle alternatives, and retries after clearing their queue", () => {
	const workshop = inputRuntimeTestConfig.items.workshop;
	const config = GameConfigSchema.parse({
		...inputRuntimeTestConfig,
		items: {
			...inputRuntimeTestConfig.items,
			recycler: {
				...timeConditions,
				...workshop,
				uid: "recycler",

				production: {
					...workshop.production!,
					lines: [
						{
							...workshop.production!.lines[0],
							...workshop.production!.lines[0],
							input: [
								{
									type: "materials",
									query: {
										distance: "far" as const,
										selector: {
											type: "item",
											itemUid: "workshop",
										},
									},
									quantity: 2,
								},
							],
							uid: "recycle",
						},
					],
				},
			},
		},
	});
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnItemFx({
				id: "receiver",
				itemUid: "recycler",
				location: sourceLocation(0),
			});
			yield* spawnItemFx({
				id: "queued",
				itemUid: "workshop",
				location: sourceLocation(1),
			});
			yield* setLineSelectionFx({
				ownerItemId: "queued",
				selection: "default",
				productionUid: null,
			});
			yield* enqueueLineFx({
				ownerItemId: "receiver",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "recycle",
				}),
			});
			yield* enqueueLineFx({
				ownerItemId: "queued",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:workshop:build",
				}),
			});
			const before = yield* readRuntimeFx();

			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const blocked = yield* readRuntimeFx();
			expect(blocked).toEqual({
				...before,
				spaceSimulationCursor: blocked.spaceSimulationCursor,
				time: expect.closeTo(before.time + 0.0375, 4),
			});

			yield* spawnItemFx({
				id: "idle",
				itemUid: "workshop",
				location: sourceLocation(2),
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const alternate = yield* readRuntimeFx();
			expect(alternate.items.find(({ id }) => id === "idle")?.location).toEqual(
				sourceLocation(2),
			);
			expect(alternate.items.find(({ id }) => id === "queued")).toEqual(
				before.items.find(({ id }) => id === "queued"),
			);
			expect(alternate.jobQueue).toEqual(before.jobQueue);
			expect(alternate.defaultProductionByOwnerItemId).toEqual(
				before.defaultProductionByOwnerItemId,
			);

			yield* clearItemJobQueueFx({
				ownerItemId: "queued",
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const retried = yield* readRuntimeFx();
			expect(retried.items.some(({ id }) => id === "queued" || id === "idle")).toBe(false);
			expect(retried.jobQueue).toEqual([]);
			expect(retried.jobs).toMatchObject([
				{
					ownerItemId: "receiver",
					remainingMs: 1000,
				},
			]);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});
