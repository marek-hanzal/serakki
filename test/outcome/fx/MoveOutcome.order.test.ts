import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { startFx } from "~/game-start/fx/startFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { startLineFx } from "~/production-job/fx/startLineFx";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { useGameFx } from "~test/support/useGameFx";

it("orders an independent Query producer against the outer Atmosphere during Move contact", () => {
	const source = createJobTestConfig(0);
	const [forgeLine] = source.items.forge.production!.lines;
	const orderedRecipe = "line:tool:work";
	const config = GameConfigSchema.parse({
		...source,
		atmospheres: [
			...source.atmospheres,
			{
				...source.atmospheres[0],
				uid: "warm",
				title: "Warm",
			},
		],
		spaces: source.spaces.map((space) =>
			space.uid === "home"
				? {
						...space,
						board: [
							{
								itemUid: "forge",
								x: 0,
								y: 0,
							},
							{
								itemUid: "water",
								x: 1,
								y: 0,
							},
							{
								itemUid: "tool",
								x: 2,
								y: 0,
							},
						],
					}
				: space,
		),
		items: {
			...source.items,
			forge: {
				...source.items.forge,
				production: {
					lines: [
						{
							...forgeLine,
							input: [],
							outcome: {
								type: "sequence",
								outcome: [
									{
										type: "atmosphere",
										atmosphereUid: "warm",
										duration: 0,
									},
									{
										type: "move",
										target: {
											type: "item",
											itemUid: "water",
										},
									},
								],
							},
						},
					],
				},
			},
			water: {
				...source.items.water,
				interactions: [
					{
						uid: "interaction:order-tool",
						on: "receive",
						selector: {
							type: "item",
							itemUid: "forge",
						},
						receiver: {
							type: "sequence",
							outcome: [
								{
									type: "order",
									target: {
										type: "query",
										itemUid: "tool",
										distance: "close",
									},
									productionUid: orderedRecipe,
								},
							],
						},
					},
				],
			},
			tool: {
				...source.items.tool,
				conditions: [
					{
						uid: "condition:default",
						title: "Default Atmosphere",
						root: {
							type: "atmosphere-phase",
							space: {
								type: "origin",
							},
							atmosphereUid: "atmosphere:default",
						},
					},
				],
				production: {
					lines: [
						{
							...forgeLine,
							uid: orderedRecipe,
							input: [],
							available: "condition:default",
							runWhile: undefined,
						},
					],
				},
			},
		},
	});
	const runtime = Effect.runSync(
		Effect.gen(function* () {
			yield* startFx();
			const initial = yield* readRuntimeFx();
			const owner = initial.items.find(({ item }) => item.uid === "forge");
			if (owner === undefined) throw new Error("Expected the starting forge.");
			yield* startLineFx({
				ownerItemId: owner.id,
				productionUid: forgeLine.uid,
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			return yield* readRuntimeFx();
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	const tool = runtime.items.find(({ item }) => item.uid === "tool");
	expect(runtime.jobs).toEqual([
		expect.objectContaining({
			ownerItemId: tool?.id,
			productionUid: orderedRecipe,
		}),
	]);
	expect(runtime.atmosphereBySpace?.[runtime.currentSpace]?.atmosphereUid).toBe("warm");
});
