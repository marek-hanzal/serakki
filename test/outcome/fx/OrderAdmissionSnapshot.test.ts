import { Effect } from "effect";
import { expect, it } from "vitest";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { createRuntimeItemFx } from "~/game-runtime/fx/createRuntimeItemFx";
import { resolveSpaceInstanceFx } from "~/space/fx/resolveSpaceInstanceFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { resolveOrderOutcomeFx } from "~/outcome/fx/resolveOrderOutcomeFx";
import { attemptOutcomePlanFx } from "~/outcome/fx/attemptOutcomePlanFx";
import { applyOrderOutcomeFx } from "~/outcome/fx/applyOrderOutcomeFx";
import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";

import { configFn, prepareFx, order, productionUid, locationFn } from "./OrderOutcome.test/fixture";

it("pins target Conditions while material admission reads siblings, and keeps nested Self's actual namespace and physical origin", () => {
	const config = configFn(true);

	config.items.forge.conditions.push({
		uid: "condition:coins",
		title: "Can receive",
		root: {
			type: "group" as const,
			operator: "and" as const,
			uid: "gate:coins",
			title: "Start balance",
			children: [
				{
					type: "counter",
					counterUid: "coins",
					min: 5,
					minInclusive: true,
					maxInclusive: true,
					not: false,
				},
			],
			not: false,
		},
	});
	for (const line of config.items.forge.production!.lines) line.available = "condition:coins";
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* prepareFx();
			const before = yield* readRuntimeFx();
			const subject = before.items.find(({ id }) => id === "near");
			if (subject === undefined) throw new Error("Missing Self producer.");
			const attemptSelfFx = (quantity: number) =>
				attemptOutcomePlanFx({
					definitions: config.items.forge,
					subject,
					origin: subject.location,
					runtime: before,
					randomSeed: "order-self-proof",
					outcome: {
						type: "sequence",
						outcome: [
							{
								type: "counter",
								counterUid: "coins",
								delta: -2,
							},
							{
								type: "item",
								subject: "item",
								itemUid: "water",
								placement: "drop",
								quantity: {
									min: quantity,
									max: quantity,
								},
							},
							{
								type: "order",
								target: {
									type: "self",
								},
								productionUid,
							},
						],
					},
				});
			const accepted = yield* attemptSelfFx(2);
			const refused = yield* attemptSelfFx(1);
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
	expect(result.accepted.runtime.jobs).toEqual([
		expect.objectContaining({
			ownerItemId: "near",
			productionUid,
		}),
	]);
	expect(
		result.accepted.runtime.items.find(({ id }) => id === "near")?.counters?.coins?.value,
	).toBe(3);
	expect(result.accepted.runtime.items.some(({ id }) => id === "ticket")).toBe(true);
	expect(result.refused).toMatchObject({
		type: "block",
		runtime: result.before,
		facts: [],
	});
	expect(result.refused.runtime).toBe(result.before);
	expect(result.canonical).toBe(result.before);

	const nestedConfig = structuredClone(config);
	for (const line of nestedConfig.items.forge.production!.lines) line.input = [];
	const balance = nestedConfig.items.forge.conditions.find(
		({ uid }) => uid === "condition:coins",
	)?.root;
	if (balance?.type !== "group") throw new Error("Expected balance group.");
	balance.children.push({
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
	expect(nested.runtime.jobs).toEqual([
		expect.objectContaining({
			ownerItemId: "nested",
			productionUid,
		}),
	]);
	expect(nested.runtime.items.find(({ id }) => id === "nested")?.counters?.coins?.value).toBe(5);
});
