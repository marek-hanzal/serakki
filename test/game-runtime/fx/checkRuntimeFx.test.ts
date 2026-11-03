import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it } from "vitest";

import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";
import { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { startTestConfig } from "~test/game-start/support/startTestConfig";

const config = prepareGameConfigFn(startTestConfig);

const runtimeWithIdsFn = (ids: readonly string[]) =>
	RuntimeSchema.parse({
		cheats: {
			enabled: false,
			everEnabled: false,
			speedUpGameplay: false,
		},
		time: 720,
		currentSpace: readSpaceInstanceIdFn({
			spaceUid: "start",
		}),
		spaceUidByInstance: {
			[readSpaceInstanceIdFn({
				spaceUid: "start",
			})]: "start",
			[readSpaceInstanceIdFn({
				spaceUid: "remote",
			})]: "remote",
		},
		items: ids.map((id, index) => ({
			id,
			item: startTestConfig.items.tree,
			revision: `revision:${index}`,
			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: index < 6 ? "start" : "remote",
				}),
				position: {
					x: index % 3,
					y: Math.floor((index % 6) / 3),
				},
			},
		})),
		jobs: [],
		jobQueue: [],
		defaultProductionByOwnerItemId: {},
	});

it.each([
	0,
	7,
])("accepts %i distinct runtime identities across Spaces", (count) => {
	const runtime = runtimeWithIdsFn(
		Array.from(
			{
				length: count,
			},
			(_, index) => `item:${index}`,
		),
	);
	const before = structuredClone(runtime);
	const result = Effect.runSync(
		checkRuntimeFx({
			runtime,
		}).pipe(Effect.provideService(GameConfigFx, config)),
	);

	expect(result.issues).toEqual([]);
	expect(runtime).toEqual(before);
});

it("reports each duplicated identity once in first-occurrence order, without sorting or changing it", () => {
	const runtime = runtimeWithIdsFn([
		"constructor",
		"item:B",
		"item:A",
		"item:A",
		"__proto__",
		"item:B",
		"item:A",
		"constructor",
		"toString",
		"__proto__",
		"item:a",
	]);
	const before = structuredClone(runtime);
	const result = Effect.runSync(
		checkRuntimeFx({
			runtime,
		}).pipe(Effect.provideService(GameConfigFx, config)),
	);

	expect(result.issues).toEqual([
		{
			type: "item:id:duplicate",
			itemId: "constructor",
		},
		{
			type: "item:id:duplicate",
			itemId: "item:B",
		},
		{
			type: "item:id:duplicate",
			itemId: "item:A",
		},
		{
			type: "item:id:duplicate",
			itemId: "__proto__",
		},
	]);
	expect(runtime).toEqual(before);
});

it("checks each cell and refreshes geometry when the same instance switches definition", () => {
	const loaded = {
		...config,
		spaces: config.spaces.map((space) =>
			space.uid === "remote"
				? {
						...space,
						width: 1,
						height: 1,
					}
				: space,
		),
	};
	const runtime = runtimeWithIdsFn([
		"inside",
		"outside",
	]);
	const rebound = {
		...runtime,
		spaceUidByInstance: {
			...runtime.spaceUidByInstance,
			[runtime.currentSpace]: "remote",
		},
	};
	const checkFx = (snapshot: RuntimeSchema.Type) =>
		checkRuntimeFx({
			runtime: snapshot,
		}).pipe(Effect.provideService(GameConfigFx, loaded));
	Effect.runSync(
		Effect.gen(function* () {
			expect((yield* checkFx(runtime)).issues).toEqual([]);
			expect((yield* checkFx(rebound)).issues).toEqual([
				{
					type: "location:unavailable",
					itemId: "outside",
					location: runtime.items[1].location,
				},
			]);
			expect((yield* checkFx(runtime)).issues).toEqual([]);
		}),
	);
});
