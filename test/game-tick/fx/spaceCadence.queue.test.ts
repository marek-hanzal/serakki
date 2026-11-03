import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { advanceRuntimeStepFx } from "~/game-tick/fx/advanceRuntimeStepFx";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import {
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import {
	configFn,
	dropFn,
	replaceRule,
	spawnFx,
	tableFn,
} from "~test/outcome/fx/PositionedItemInteraction.test/fixture";
import { useGameFx } from "~test/support/useGameFx";

// An earlier instant Job may move a queued owner; phase-entry membership must not authorize its later start.
it("leaves a request queued when a preceding placement interaction moves its owner into a sleeping room", () => {
	const base = configFn({
		...replaceRule,
		lines: replaceRule.lines.map((line) =>
			line.uid !== replaceRule.rule.receiver?.[0].lineUid
				? line
				: {
						...line,
						outcome: tableFn([
							{
								type: "item",
								subject: "self",
								placement: "drop",
								destination: {
									type: "space",
									spaceUid: "room-2",
								},
								...constantOutcomeConditions,
							},
						]),
					},
		),
	});
	const productionFn = (uid: string, runtimeMs: number) => ({
		maxQueueSize: 1,
		lines: [
			{
				uid,
				lineUid: uid,
				runtimeMs,
				default: false,
				ui: "default",
				show: "condition:always",
				hide: "condition:never",
			},
		],
	});
	const config = GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			source: {
				...base.items.source,
				lines: [
					...base.items.source.lines,
					{
						uid: "send",
						title: "Send",
						...constantLineConditions,
						input: [],
						outcome: tableFn([
							dropFn(),
						]),
					},
				],
				production: productionFn("send", 0),
			},
			target: {
				...base.items.target,
				lines: [
					{
						uid: "work",
						title: "Work",
						...constantLineConditions,
						input: [],
					},
				],
				production: productionFn("work", 100),
			},
		},
	});
	const home = readSpaceInstanceIdFn({
		spaceUid: "home",
	});
	const remote = readSpaceInstanceIdFn({
		spaceUid: "remote",
	});
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* spawnFx("sender", "source", 0, home);
			yield* spawnFx("target", "target", 1, remote);
			for (const [ownerItemId, uid] of [
				[
					"sender",
					"send",
				],
				[
					"target",
					"work",
				],
			])
				yield* enqueueLineFx({
					ownerItemId,
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid,
					}),
				});
			return yield* modifyRuntimeFx((runtime) =>
				Effect.gen(function* () {
					const step = yield* advanceRuntimeStepFx(
						runtime,
						new Set([
							home,
							remote,
						]),
					);
					return [
						step.runtime,
						step.runtime,
						step.facts,
					] as const;
				}),
			);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(result.items.find(({ id }) => id === "target")?.location).toMatchObject({
		scope: "board",
		space: readSpaceInstanceIdFn({
			spaceUid: "room-2",
		}),
	});
	expect(result.jobs).toEqual([]);
	expect(result.jobQueue).toMatchObject([
		{
			ownerItemId: "target",
		},
	]);
});
