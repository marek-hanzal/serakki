import { Effect } from "effect";
import { expect, it } from "vitest";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { createRuntimeItemFx } from "~/game-runtime/fx/createRuntimeItemFx";
import { resolveSpaceInstanceFx } from "~/space/fx/resolveSpaceInstanceFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { resolveOrderOutcomeFx } from "~/outcome/fx/resolveOrderOutcomeFx";
import { attemptOutcomePlanFx } from "~/outcome/fx/attemptOutcomePlanFx";
import { applyOrderOutcomeFx } from "~/outcome/fx/applyOrderOutcomeFx";
import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import {
	attemptFx,
	configFn,
	prepareFx,
	order,
	productionUid,
	locationFn,
	OrderTestUids as O,
} from "./OrderOutcome.test/fixture";

it("pins target Conditions while material admission reads siblings, and keeps nested Self's actual namespace and physical origin", () => {
	const config = configFn(true);
	config.items[U.forge].conditions.push({
		uid: 211,
		title: "Can receive",
		root: {
			type: "group",
			operator: "and",
			uid: 212,
			title: "Start balance",
			children: [
				{
					type: "counter",
					counterUid: O.coins,
					min: 5,
					minInclusive: true,
					maxInclusive: true,
					not: false,
				},
			],
			not: false,
		},
	});
	for (const line of config.items[U.forge].production!.lines) line.available = 211;
	const result = Effect.runSync(
		Effect.gen(function* () {
			const roles = yield* prepareFx();
			const before = yield* readRuntimeFx();
			const subject = before.items.find(({ id }) => id === roles.near.id);
			if (subject === undefined) throw new Error("Missing Self producer.");
			const attemptSelfFx = (quantity: number) =>
				modifyRuntimeFx((canonical) =>
					Effect.gen(function* () {
						const attempted = yield* attemptOutcomePlanFx({
							definitions: config.items[U.forge],
							subject,
							origin: subject.location,
							runtime: before,
							outcome: {
								type: "sequence",
								outcome: [
									{
										type: "counter",
										counterUid: O.coins,
										delta: -2,
									},
									{
										type: "item",
										subject: "item",
										itemUid: U.water,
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
						return [
							attempted,
							canonical,
							[],
						] as const;
					}),
				);
			const accepted = yield* attemptSelfFx(2);
			const refused = yield* attemptSelfFx(1);
			return {
				roles,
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
	expect(result.accepted.runtime.jobs).toEqual([
		expect.objectContaining({
			ownerItemId: result.roles.near.id,
			productionUid,
		}),
	]);
	expect(
		result.accepted.runtime.items.find(({ id }) => id === result.roles.near.id)?.counters?.[
			O.coins
		]?.value,
	).toBe(3);
	expect(result.accepted.runtime.items.some(({ id }) => id === result.roles.ticket.id)).toBe(
		true,
	);
	expect(result.refused).toMatchObject({
		runtime: result.before,
		facts: [],
	});
	expect(result.refused.runtime).toBe(result.before);
	expect(result.canonical).toBe(result.before);

	const nestedConfig = structuredClone(config);
	for (const line of nestedConfig.items[U.forge].production!.lines) line.input = [];
	const balance = nestedConfig.items[U.forge].conditions.find(({ uid }) => uid === 211)?.root;
	if (balance?.type !== "group") throw new Error("Expected balance group.");
	balance.children.push({
		type: "in-space",
		spaceUid: U.remote,
		not: false,
	});
	const nested = Effect.runSync(
		Effect.gen(function* () {
			const actor = yield* spawnItemFx({
				itemUid: U.forge,
				spaceUid: U.home,
				position: {
					x: 1,
					y: 0,
				},
			});
			const pinned = yield* readRuntimeFx();
			return yield* modifyRuntimeFx((canonical) =>
				Effect.gen(function* () {
					const outer = {
						...pinned,
						items: pinned.items.map((item) =>
							item.id === actor.id
								? {
										...item,
										counters: {
											...item.counters,
											[O.coins]: {
												min: 0,
												...item.counters![O.coins]!,
												value: 0,
											},
										},
									}
								: item,
						),
					};
					const initialized = yield* resolveSpaceInstanceFx({
						spaceUid: U.remote,
						runtime: outer,
					});
					if (initialized === undefined) throw new Error("Missing nested global room");
					const remote = readSpaceInstanceIdFn({
						spaces: initialized.runtime.spaces,
						spaceUid: U.remote,
					});
					if (remote === undefined) throw new Error("Missing initialized nested room");
					const definition = (yield* GameConfigFx).itemById.get(U.forge);
					if (definition === undefined)
						throw new Error("Missing nested producer definition");
					const subject = yield* createRuntimeItemFx({
						id: actor.id,
						item: definition,
						location: {
							space: remote,
							position: {
								x: 3,
								y: 1,
							},
						},
					});
					const context = {
						...initialized.runtime,
						items: initialized.runtime.items.map((item) =>
							item.id === subject.id ? subject : item,
						),
					};
					// Facts, captured Self and contact context deliberately describe different immutable versions.
					const applied = yield* Effect.gen(function* () {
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
							origin: locationFn(pinned, 0),
						});
						return yield* applyOrderOutcomeFx({
							outcome: resolved,
							runtime: context,
						});
					}).pipe(
						Effect.provideService(RuntimeFx, {
							read: Effect.succeed(outer),
						}),
					);
					return [
						{
							actor,
							applied,
						},
						canonical,
						[],
					] as const;
				}),
			);
		}).pipe(
			useGameFx({
				config: nestedConfig,
			}),
		),
	);
	expect(nested.applied.runtime.jobs).toEqual([
		expect.objectContaining({
			ownerItemId: nested.actor.id,
			productionUid,
		}),
	]);
	expect(
		nested.applied.runtime.items.find(({ id }) => id === nested.actor.id)?.counters?.[O.coins]
			?.value,
	).toBe(5);
});

it.each([
	{
		gate: "available",
		atmosphereUid: U.atmosphere,
		starts: true,
	},
	{
		gate: "runWhile",
		atmosphereUid: 213,
		starts: false,
	},
] as const)(
	"pins Order $gate before a sibling Atmosphere change",
	({ gate, atmosphereUid, starts }) => {
		const config = configFn();
		config.atmospheres.push({
			uid: 213,
			title: "Warm",
			lighting: {
				shadowCapacity: 1,
				phases: [],
			},
		});
		config.items[U.forge].conditions.push({
			uid: 214,
			title: "Start Atmosphere",
			root: {
				type: "atmosphere-phase",
				space: {
					type: "origin",
				},
				atmosphereUid,
				not: false,
			},
		});
		const line = config.items[U.forge].production?.lines.find(
			({ uid }) => uid === productionUid,
		);
		if (line === undefined) throw new Error("Missing Order recipe.");
		line[gate] = 214;
		const { roles, before, attempted } = Effect.runSync(
			Effect.gen(function* () {
				const roles = yield* prepareFx();
				const before = yield* readRuntimeFx();
				const attempted = yield* attemptFx(config, before, [
					{
						type: "atmosphere",
						atmosphereUid: 213,
						duration: 0,
					},
					order,
				]);
				return {
					roles,
					before,
					attempted,
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		if (starts) {
			expect(attempted.runtime.jobs).toEqual([
				expect.objectContaining({
					ownerItemId: roles.near.id,
					productionUid,
				}),
			]);
			expect(attempted.runtime.atmosphereBySpace?.[before.currentSpace]?.atmosphereUid).toBe(
				213,
			);
		} else {
			expect(attempted.runtime).toBe(before);
			expect(attempted.facts).toEqual([]);
		}
	},
);
