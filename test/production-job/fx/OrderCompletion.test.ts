import { DirectOutcomePlanSchema } from "~/outcome/schema/DirectOutcomePlanSchema";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { configFn, locationFn } from "~test/outcome/fx/OrderOutcome.test/fixture";
import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { enqueueDefaultLineFx } from "~/production-job/fx/enqueueDefaultLineFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";

// A normal refused Order at earned completion must retain work, never fail-stop the Game.
it("keeps a zero-duration Production ready when nobody accepts Order, then retries once through the ordinary queue phase", () => {
	const config = configFn();
	for (const line of config.items.forge.production!.lines) line.available = undefined;
	const source = config.items.water;
	const { uid, title, conditionUid, ...plan } = source.reactions![0];
	const outcome = DirectOutcomePlanSchema.parse(plan);
	source.reactions = undefined;

	source.production = {
		maxQueueSize: 1,
		defaultLineUid: "source:order",
		lines: [
			{
				uid: "source:order",
				title: "Order",
				input: [],
				outcome,
				runtimeMs: 0,
				ui: "default",
			},
		],
	};
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* spawnItemFx({
				id: "source",
				itemUid: "water",
				location: locationFn(0),
			});
			yield* enqueueDefaultLineFx({
				ownerItemId: "source",
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const blocked = yield* readRuntimeFx();
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const retry = yield* readRuntimeFx();
			yield* spawnItemFx({
				id: "target",
				itemUid: "forge",
				location: locationFn(1),
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const accepted = yield* readRuntimeFx();
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			return {
				blocked,
				retry,
				accepted,
				next: yield* readRuntimeFx(),
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(result.blocked.jobs).toEqual([
		expect.objectContaining({
			ownerItemId: "source",
			remainingMs: 0,
		}),
	]);
	expect(result.retry.jobs).toEqual(result.blocked.jobs);
	expect(result.retry.jobQueue).toEqual([]);
	expect(result.accepted.jobs).toEqual([
		expect.objectContaining({
			ownerItemId: "target",
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: "recipe:slow",
			}),
			durationMs: 500,
			remainingMs: 500,
		}),
	]);
	expect(result.next.jobs).toHaveLength(1);
	expect(result.next.items.find(({ id }) => id === "target")?.counters?.coins?.value).toBe(2);
});
