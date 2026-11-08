import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { timeConditions } from "~test/condition/support/timeConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import {
	configFn,
	dropFn,
	untargetedDropFn,
	spawnFx,
	tableFn,
} from "./PositionedItemDrop.test/fixture";

it("preserves a working target while positioned output and independent work finish in the same step", () => {
	const base = configFn();
	const send = ProductionLineSchema.parse({
		runtimeMs: 100,
		uid: "send",
		title: "Send",
		input: [],
		outcome: tableFn([
			dropFn(),
		]),
	});
	const work = ProductionLineSchema.parse({
		outcome: {
			type: "sequence",
			outcome: [],
		},
		runtimeMs: 100,
		uid: "work",
		title: "Work",
		input: [],
	});
	const independent = ProductionLineSchema.parse({
		...send,
		uid: "independent",
		outcome: tableFn([
			{
				...untargetedDropFn(1, "home"),
				itemUid: "output",
			},
		]),
	});
	const config = GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			source: {
				...timeConditions,
				...base.items.source,
				production: {
					lines: [
						{
							...send,
							uid: "send",
							runtimeMs: 100,
							ui: "default",
						},
					],
				},
			},
			target: {
				...timeConditions,
				...base.items.target,

				production: {
					lines: [
						{
							...work,
							uid: "work",
							runtimeMs: 1000,
							ui: "default",
						},
					],
				},
			},
			blocker: {
				...timeConditions,
				...base.items.blocker,

				production: {
					lines: [
						{
							...independent,
							uid: "independent",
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
				productionUid: "work",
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
				yield* startLineFx({
					ownerItemId,
					productionUid: lineUid,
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
	expect(result.runtime.jobs).toMatchObject([
		{
			ownerItemId: "target",
			productionUid: "work",
		},
	]);
	expect(result.runtime.items.find(({ id }) => id === "target")?.item.uid).toBe("target");
	expect(result.runtime.items.filter(({ item }) => item.uid === "source")).toHaveLength(2);
	expect(result.runtime.items.find(({ item }) => item.uid === "result")).toBeUndefined();
	expect(result.runtime.items.find(({ item }) => item.uid === "output")).toBeDefined();
	expect(
		result.events.filter(({ type }) => type === "job:aborted" || type === "item:interacted"),
	).toEqual([]);
});
