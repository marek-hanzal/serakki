import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { configFn, OrderTestUids as O } from "~test/outcome/fx/OrderOutcome.test/fixture";
import { JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { startActionLineFx } from "~/production-job/fx/startActionLineFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";

// A normal refused Order at earned completion must retain work, never fail-stop the Game.
it("keeps a zero-duration Production ready when nobody accepts Order, then retries through ordinary paid completion", () => {
	const config = configFn();
	for (const line of config.items[U.forge].production!.lines) line.runWhile = undefined;
	const source = config.items[U.water];
	const { uid, intervalMs, available, ...plan } = source.interval![0];
	const outcome = OutcomePlanSchema.parse(plan);
	source.interval = undefined;
	source.production = {
		lines: [
			{
				uid: 206,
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
			const owner = yield* spawnItemFx({
				itemUid: U.water,
				spaceUid: U.home,
				position: {
					x: 0,
					y: 0,
				},
			});
			yield* startActionLineFx({
				ownerItemId: owner.id,
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const blocked = yield* readRuntimeFx();
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const retry = yield* readRuntimeFx();
			const target = yield* spawnItemFx({
				itemUid: U.forge,
				spaceUid: U.home,
				position: {
					x: 1,
					y: 0,
				},
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const accepted = yield* readRuntimeFx();
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			return {
				owner,
				target,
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
			ownerItemId: result.owner.id,
			remainingMs: 0,
		}),
	]);
	expect(result.retry.jobs).toEqual(result.blocked.jobs);
	expect(result.accepted.jobs).toEqual([
		expect.objectContaining({
			ownerItemId: result.target.id,
			productionUid: O.slow,
			durationMs: 500,
			remainingMs: 500,
		}),
	]);
	expect(result.next.jobs).toHaveLength(1);
	expect(
		result.next.items.find(({ id }) => id === result.target.id)?.counters?.[O.coins]?.value,
	).toBe(5);
});
