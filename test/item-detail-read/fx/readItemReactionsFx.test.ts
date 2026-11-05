import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readItemReactionsFx } from "~/item-detail-read/fx/readItemReactionsFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";

it("projects Reaction world inputs and saved activation independently of Production buffers without dispatching a read", () => {
	const base = createJobTestConfig();
	const forge = base.items.forge;
	const recipe = forge.production!.lines[0];
	const config = GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			water: {
				...base.items.water,
				groups: [
					"Supply",
				],
			},
			forge: {
				...forge,
				ui: "reaction",
				trigger: "open",
				reactions: [
					{
						uid: "react",
						title: "React",
						conditionUid: "condition:daytime",
						lines: [
							{
								uid: "line:forge:reaction",
								title: recipe.title,
								description: recipe.description,
								input: recipe.input.map((input) =>
									input.type === "materials" && input.mode === "consume"
										? {
												...input,
												query: {
													...input.query,
													selector: {
														type: "group",
														group: "Supply",
													},
												},
											}
										: input,
								),
								outcome: recipe.outcome,
								available: recipe.available,
								weight: 1,
							},
						],
					},
				],
			},
		},
	});
	const result = Effect.runSync(
		Effect.gen(function* () {
			const space = readSpaceInstanceIdFn({
				spaceUid: "home",
			});
			const owner = yield* spawnItemFx({
				id: "owner",
				itemUid: "forge",
				location: {
					scope: "board",
					space,
					position: {
						x: 0,
						y: 0,
					},
				},
			});
			for (const [index, itemUid] of [
				"water",
				"water",
				"water",
				"tool",
			].entries())
				yield* spawnItemFx({
					id: `input:${index}`,
					itemUid,
					location: {
						scope: "board",
						space,
						position: {
							x: index + 1,
							y: 0,
						},
					},
				});
			const before = yield* readRuntimeFx();
			const preview = yield* readItemReactionsFx({
				item: owner.item,
				runtime: before,
			});
			const live = yield* readItemReactionsFx({
				item: owner.item,
				owner,
				runtime: before,
			});
			const unchanged = yield* readRuntimeFx();
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const after = yield* readRuntimeFx();
			const current = after.items.find(({ id }) => id === owner.id);
			if (current === undefined)
				throw new Error("Reaction removed an owner without an Outcome.");
			const settled = yield* readItemReactionsFx({
				item: current.item,
				owner: current,
				runtime: after,
			});
			return {
				before,
				preview,
				live,
				unchanged,
				after,
				settled,
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(result.preview[0]?.observation).toBeUndefined();
	expect(result.preview[0]?.candidates[0]?.requirements).toBeUndefined();
	expect(result.live[0]?.status).toBe("armed");
	expect(result.live[0]?.observation?.active).toBe(true);
	expect(
		result.live[0]?.candidates[0]?.requirements?.input.map(({ resolution }) => resolution),
	).toMatchObject([
		{
			type: "materials",
			storedQuantity: 3,
			ready: true,
		},
		{
			type: "materials",
			storedQuantity: 1,
			ready: true,
		},
	]);
	expect(result.live[0]?.candidates[0]?.requirements?.plan).toBeDefined();
	expect(result.unchanged).toBe(result.before);
	expect(result.after.jobs).toHaveLength(0);
	expect(result.after.jobQueue).toHaveLength(0);
	expect(result.after.items.filter((item) => item.location.scope === "delivery")).toHaveLength(0);
	expect(result.after.items.filter(({ item }) => item.uid === "water")).toHaveLength(0);
	expect(result.settled[0]?.status).toBe("fired");
});
