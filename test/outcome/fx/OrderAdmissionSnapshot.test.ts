import { Effect } from "effect";
import { expect, it } from "vitest";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { createRuntimeItemFx } from "~/game-runtime/fx/createRuntimeItemFx";
import { resolveSpaceInstanceFx } from "~/space/fx/resolveSpaceInstanceFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { resolveOrderOutcomeFx } from "~/outcome/fx/resolveOrderOutcomeFx";
import { applyOrderOutcomeFx } from "~/outcome/fx/applyOrderOutcomeFx";
import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { constantOutcomeConditions } from "~test/condition/support/constantConditions";
import {
	configFn,
	prepareFx,
	attemptFx,
	order,
	executionUid,
	locationFn,
} from "./OrderOutcome.test/fixture";

it("pins target Conditions while queue affordability reads siblings, and keeps nested Self's actual namespace and physical origin", () => {
	const config = configFn();

	config.items.forge.conditions.push({
		uid: "condition:coins",
		title: "Can receive",
		ruleSets: [
			{
				uid: "gate:coins",
				title: "Start balance",
				rules: [
					{
						type: "counter",
						counterUid: "coins",
						target: {
							type: "self",
						},
						min: 5,
						minInclusive: true,
						maxInclusive: true,
						not: false,
					},
				],
				not: false,
			},
		],
	});
	config.items.forge.lines[0]!.enable = "condition:coins";
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* prepareFx();
			const before = yield* readRuntimeFx();
			const reduction = {
				type: "counter",
				counterUid: "coins",
				target: order.target,
				operation: "subtract",
				amount: 2,
				...constantOutcomeConditions,
			} as const;
			const accepted = yield* attemptFx(config, before, [
				reduction,
				order,
			]);
			const refused = yield* attemptFx(config, before, [
				{
					...reduction,
					amount: 3,
				},
				order,
			]);
			return {
				before,
				accepted,
				refused,
				canonical: yield* readRuntimeFx(),
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(result.accepted.type).toBe("success");
	expect(result.accepted.runtime.jobQueue).toEqual([
		expect.objectContaining({
			ownerItemId: "near",
			executionUid,
		}),
	]);
	expect(
		result.accepted.runtime.items.find(({ id }) => id === "near")?.counters?.coins?.value,
	).toBe(3);
	expect(result.accepted.runtime.items.some(({ id }) => id === "ticket")).toBe(false);
	expect(result.refused).toMatchObject({
		type: "block",
		runtime: result.before,
		facts: [],
	});
	expect(result.refused.runtime).toBe(result.before);
	expect(result.canonical).toBe(result.before);

	const nestedConfig = structuredClone(config);
	nestedConfig.items.forge.conditions
		.flatMap(({ ruleSets }) => ruleSets)
		.find(({ uid }) => uid === "gate:coins")!
		.rules.push({
			type: "in-space",
			spaceUid: "remote",
			not: false,
		});
	const nested = Effect.runSync(
		Effect.gen(function* () {
			yield* spawnItemFx({
				id: "nested",
				itemUid: "forge",
				location: locationFn(1),
			});
			const pinned = yield* readRuntimeFx();
			const outer = {
				...pinned,
				items: pinned.items.map((item) =>
					item.id === "nested"
						? {
								...item,
								counters: {
									...item.counters,
									coins: {
										...item.counters!.coins!,
										value: 0,
									},
								},
							}
						: item,
				),
			};
			const initialized = yield* resolveSpaceInstanceFx({
				spaceUid: "remote",
				runtime: outer,
			});
			const subject = yield* createRuntimeItemFx({
				id: "nested",
				item: nestedConfig.items.forge,
				location: {
					...locationFn(3, 1),
					space: readSpaceInstanceIdFn({
						spaceUid: "remote",
					}),
				},
			});
			const context = {
				...initialized!.runtime,
				items: initialized!.runtime.items.map((item) =>
					item.id === subject.id ? subject : item,
				),
			};
			return yield* Effect.gen(function* () {
				const resolved = yield* resolveOrderOutcomeFx({
					definitions: nestedConfig.items.water,
					outcome: {
						...order,
						target: {
							type: "self",
						},
					},
					subjectItemId: subject.id,
					subject,
					contextRuntime: context,
					origin: locationFn(0),
				});
				return yield* applyOrderOutcomeFx({
					outcome: resolved!,
					runtime: context,
				});
			}).pipe(
				Effect.provideService(RuntimeFx, {
					read: Effect.succeed(outer),
				}),
			);
		}).pipe(
			useGameFx({
				config: nestedConfig,
			}),
		),
	);
	expect(nested.runtime.jobQueue).toEqual([
		expect.objectContaining({
			ownerItemId: "nested",
			executionUid,
		}),
	]);
	expect(nested.runtime.items.find(({ id }) => id === "nested")?.counters?.coins?.value).toBe(5);
});
