import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { timeConditions } from "~test/condition/support/timeConditions";
import { InteractionTestUids as U } from "~test/item-apply-receive/support/createInteractionTestConfig";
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
		uid: 601,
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
		uid: 602,
		title: "Work",
		input: [],
	});
	const independent = ProductionLineSchema.parse({
		...send,
		uid: 603,
		outcome: tableFn([
			{
				...untargetedDropFn(1, U.home),
				itemUid: U.output,
			},
		]),
	});
	const config = GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			[U.source]: {
				...base.items[U.source],
				...timeConditions({
					daytime: 1101,
					daytimeRuleSet: 1102,
					nighttime: 1103,
					nighttimeRuleSet: 1104,
				}),
				production: {
					lines: [
						{
							...send,
							uid: 601,
							runtimeMs: 100,
							ui: "default",
						},
					],
				},
			},
			[U.target]: {
				...base.items[U.target],
				...timeConditions({
					daytime: 1111,
					daytimeRuleSet: 1112,
					nighttime: 1113,
					nighttimeRuleSet: 1114,
				}),
				production: {
					lines: [
						{
							...work,
							uid: 602,
							runtimeMs: 1000,
							ui: "default",
						},
					],
				},
			},
			[U.blocker]: {
				...base.items[U.blocker],
				...timeConditions({
					daytime: 1121,
					daytimeRuleSet: 1122,
					nighttime: 1123,
					nighttimeRuleSet: 1124,
				}),
				production: {
					lines: [
						{
							...independent,
							uid: 603,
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
			const sender = yield* spawnFx(U.source, 0, U.home);
			const independentOwner = yield* spawnFx(U.blocker, 2, U.home);
			const target = yield* spawnFx(U.target, 1);
			yield* startLineFx({
				ownerItemId: target.id,
				productionUid: 602,
			});
			for (const [ownerItemId, lineUid] of [
				[
					sender.id,
					601,
				],
				[
					independentOwner.id,
					603,
				],
			] as const)
				yield* startLineFx({
					ownerItemId,
					productionUid: lineUid,
				});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			return {
				target,
				transition: yield* (yield* CommittedTransitionsFx).read,
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(result.transition.runtime.jobs).toMatchObject([
		{
			ownerItemId: result.target.id,
			productionUid: 602,
		},
	]);
	expect(
		result.transition.runtime.items.find(({ id }) => id === result.target.id)?.item.uid,
	).toBe(U.target);
	expect(
		result.transition.runtime.items.filter(({ item }) => item.uid === U.source),
	).toHaveLength(2);
	expect(
		result.transition.runtime.items.find(({ item }) => item.uid === U.result),
	).toBeUndefined();
	expect(result.transition.runtime.items.find(({ item }) => item.uid === U.output)).toBeDefined();
	expect(
		result.transition.events.filter(
			({ type }) => type === "job:aborted" || type === "item:interacted",
		),
	).toEqual([]);
});
