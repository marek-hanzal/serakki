import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import { useGameFx } from "~test/support/useGameFx";
import { configFn, locationFn, lockFn, spawnOwnerFx } from "./LineSelectionLock.test/fixture";

it("rejects Lock in fixed Production even behind false gates and zero chance", () => {
	const config = configFn();
	config.items.source.lines[0].outcome = [
		{
			weight: 1,
			enable: "condition:never",
			disable: "condition:never",
			roll: [
				{
					type: "chance",
					chance: 0,
					outcome: [
						{
							...lockFn(),
							enable: "condition:never",
						},
					],
				},
			],
		},
	];
	config.items.source.production = {
		maxQueueSize: 1,
		lines: [
			{
				uid: "production:a",
				lineUid: "a",
				runtimeMs: 100,
				default: false,
				ui: "default",
				show: "condition:always",
				hide: "condition:never",
			},
		],
	};
	const parsed = GameConfigSchema.safeParse(config);
	expect(parsed.success).toBe(false);
	if (!parsed.success)
		expect(parsed.error.issues).toContainEqual(
			expect.objectContaining({
				path: [
					"items",
					"source",
					"production",
					"lines",
					0,
					"lineUid",
				],
				message: expect.stringContaining("weighted Line pool"),
			}),
		);
	delete config.items.source.production;
	Effect.runSync(
		Effect.gen(function* () {
			const owner = yield* spawnOwnerFx();
			const result = yield* resolveOutcomeTableFx({
				definitions: owner.item,
				ownerItemId: owner.id,
				origin: locationFn(),
				outcome: owner.item.lines[0].outcome!,
			}).pipe(Effect.result);
			expect(result._tag).toBe("Failure");
			if (result._tag === "Failure")
				expect(result.failure).toMatchObject({
					_tag: "OutcomeContextError",
					reason: "missing-line-selection",
				});
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});
