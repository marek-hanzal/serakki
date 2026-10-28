import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect, Random, Result } from "effect";
import { expect, it } from "vitest";

import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { planDropPlacementFx } from "~/item-placement/fx/planDropPlacementFx";
import { makeFixedRandomFx } from "~test/support/makeFixedRandomFx";
import {
	boardLocation,
	placementTestConfig,
} from "~test/item-placement/support/placementTestConfig";

it("rejects insufficient board capacity before allocating identities, including return leases", () => {
	let identities = 0;
	const item = {
		id: "origin",
		item: placementTestConfig.items.origin,

		revision: "revision",
	};
	const runtime: RuntimeSchema.Type = {
		cheats: {
			enabled: false,
			everEnabled: false,
			speedUpGameplay: false,
		},
		time: 720,
		currentSpace: 0,
		templateUidBySpace: {},
		jobs: [],
		jobQueue: [],
		defaultLineByOwnerItemId: {},
		items: [
			{
				...item,
				location: boardLocation(0),
			},
			{
				...item,
				id: "travelling",
				location: {
					scope: "delivery",
					phase: "returning",
					generation: 0,
					origin: boardLocation(1),
					returnFrom: boardLocation(3),
					remainingDurationMs: 100,
				},
			},
			{
				...item,
				id: "other-space",
				location: {
					...boardLocation(3),
					space: 1,
				},
			},
		],
	};
	const props = {
		drop: {
			type: "item" as const,
			itemUid: "board-only",
			placement: "drop" as const,
			quantity: 2,
		},
		origin: boardLocation(0),
		runtime,
	};
	Effect.runSync(
		Effect.gen(function* () {
			const rejected = yield* Effect.result(
				planDropPlacementFx({
					...props,
					drop: {
						...props.drop,
						quantity: 3,
					},
				}),
			);
			expect(Result.isFailure(rejected)).toBe(true);
			if (Result.isFailure(rejected))
				expect(rejected.failure).toMatchObject({
					_tag: "PlacementUnavailableError",
					reason: "board:full",
					remainingQuantity: 1,
				});
			expect(identities).toBe(0);
			const accepted = yield* planDropPlacementFx(props);
			expect(accepted.spawn.map((item) => item.location)).toEqual([
				boardLocation(2),
				boardLocation(3),
			]);
			expect(identities).toBe(4);
		}).pipe(
			Effect.provideService(GameConfigFx, prepareGameConfigFn(placementTestConfig)),
			Effect.provideService(
				RuntimeIdentityFx,
				Effect.sync(() => `identity-${++identities}`),
			),
		),
	);
});

it("places one random spawn beyond occupied and leased cells with stable ties and exact entropy", () => {
	const config = prepareGameConfigFn(
		GameConfigSchema.parse({
			...placementTestConfig,
			meta: {
				...placementTestConfig.meta,
				board: {
					width: 3,
					height: 3,
				},
			},
		}),
	);
	const origin = {
		...boardLocation(1),
		position: {
			x: 1,
			y: 1,
		},
	};
	const runtime: RuntimeSchema.Type = {
		cheats: {
			enabled: false,
			everEnabled: false,
			speedUpGameplay: false,
		},
		time: 720,
		currentSpace: 0,
		templateUidBySpace: {},
		jobs: [],
		jobQueue: [],
		defaultLineByOwnerItemId: {},
		items: [
			{
				id: "origin",
				item: placementTestConfig.items.origin,
				revision: "revision:origin",
				location: origin,
			},
			{
				id: "returning",
				item: placementTestConfig.items.origin,
				revision: "revision:returning",
				location: {
					scope: "delivery",
					phase: "returning",
					generation: 0,
					origin: boardLocation(1),
					returnFrom: origin,
					remainingDurationMs: 100,
				},
			},
		],
	};
	const before = structuredClone(runtime);
	let identities = 0;
	const result = Effect.runSync(
		Effect.gen(function* () {
			const plan = yield* planDropPlacementFx({
				drop: {
					type: "item",
					itemUid: "board-only",
					placement: "random",
					quantity: 1,
				},
				origin,
				runtime,
			});
			return {
				plan,
				nextRandom: yield* Random.next,
			};
		}).pipe(
			Effect.provideService(GameConfigFx, config),
			Effect.provideService(
				RuntimeIdentityFx,
				Effect.sync(() => `single:${++identities}`),
			),
			Effect.provideServiceEffect(
				Random.Random,
				makeFixedRandomFx([
					4 / 9,
					0.123,
				]),
			),
		),
	);
	expect(result.plan.spawn).toEqual([
		expect.objectContaining({
			id: "runtime:item:single:1",
			revision: "revision:single:2",
			location: {
				...boardLocation(0),
				position: {
					x: 0,
					y: 1,
				},
			},
		}),
	]);
	expect(result.nextRandom).toBe(0.123);
	expect(identities).toBe(2);
	expect(runtime).toEqual(before);
});
