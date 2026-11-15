import { Effect } from "effect";
import { expect, it } from "vitest";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { advanceRuntimeStepFx } from "~/game-tick/fx/advanceRuntimeStepFx";
import { JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import { useGameFx } from "~test/support/useGameFx";
import {
	configFn,
	prepareFx,
	attemptFx,
	productionUid,
	OrderTestUids as O,
} from "./OrderOutcome.test/fixture";

it("defers a self-ordering zero-duration Job to one completion per Tick cohort", () => {
	const config = configFn();
	const line = config.items[U.forge].production!.lines.find(({ uid }) => uid === productionUid)!;
	config.items[U.water].interval = undefined;
	line.runtimeMs = 0;
	line.input = [];
	line.outcome = {
		type: "sequence",
		outcome: [
			{
				type: "order",
				target: {
					type: "self",
				},
				productionUid,
			},
		],
	};
	const result = Effect.runSync(
		Effect.gen(function* () {
			const roles = yield* prepareFx();
			const store = yield* RuntimeStoreFx;
			const cursor = (yield* store.readCheckpoint).identityCursor;
			const applied = yield* attemptFx(config, yield* readRuntimeFx());
			expect((yield* store.readCheckpoint).identityCursor - cursor).toBe(1);
			const inspectStepFx = (runtime: RuntimeSchema.Type) =>
				modifyRuntimeFx((canonical) =>
					Effect.gen(function* () {
						const step = yield* advanceRuntimeStepFx(runtime);
						return [
							step,
							canonical,
							[],
						] as const;
					}),
				);
			const first = yield* inspectStepFx(applied.runtime);
			expect((yield* store.readCheckpoint).identityCursor - cursor).toBe(2);
			const second = yield* inspectStepFx(first.runtime);
			return {
				roles,
				cursor,
				identities: (yield* store.readCheckpoint).identityCursor - cursor,
				applied,
				first,
				second,
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(result.identities).toBe(3);
	for (const [index, step] of [
		result.applied,
		result.first,
		result.second,
	].entries()) {
		expect(step.runtime.jobs).toEqual([
			expect.objectContaining({
				id: result.cursor + index + 1,
				ownerItemId: result.roles.near.id,
				productionUid,
				remainingMs: 0,
			}),
		]);
		expect(step.facts.filter(({ type }) => type === "job:completed")).toHaveLength(
			index === 0 ? 0 : 1,
		);
	}
});

it("lets a ticket Interval order one factory, consume itself without charging timed work again", () => {
	const config = configFn();
	config.items[U.water].interval = undefined;
	config.items[U.tool].interval = [
		{
			uid: O.orders,
			intervalMs: 100,
			type: "sequence",
			outcome: [
				{
					type: "order",
					target: {
						type: "query",
						itemUid: U.forge,
						distance: "any",
					},
					productionUid,
				},
				{
					type: "remove",
				},
			],
		},
	];
	const result = Effect.runSync(
		Effect.gen(function* () {
			const roles = yield* prepareFx();
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const started = yield* readRuntimeFx();
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			return {
				roles,
				started,
				next: yield* readRuntimeFx(),
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(result.started.items.some(({ id }) => id === result.roles.ticket.id)).toBe(false);
	expect(result.started.jobs).toEqual([
		expect.objectContaining({
			productionUid,
			durationMs: 500,
			remainingMs: 500,
		}),
	]);
	expect(result.next.jobs).toEqual([
		expect.objectContaining({
			id: result.started.jobs[0]?.id,
			remainingMs: 400,
		}),
	]);
});
