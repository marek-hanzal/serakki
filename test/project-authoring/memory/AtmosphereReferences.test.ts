import { timeConditions } from "~test/condition/support/timeConditions";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { DefaultAtmosphereLighting } from "~/atmosphere/constant/DefaultAtmosphereLighting";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { createMemoryProjectRepositoryFx } from "~/project-authoring/fx/createMemoryProjectRepositoryFx";
import { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";

// A saved Rule-only calendar reference must block deletion even without a Space assignment.
it("rejects missing Atmosphere references from Item and Space RuleSets without publishing or losing the valid selection", async () => {
	for (const ownerKind of [
		"item",
		"space",
	] as const) {
		const source = structuredClone(studioTestPayload.config);
		const ruleSet = ConditionSchema.shape.root.parse({
			type: "group" as const,
			operator: "and" as const,
			uid: "calendar",
			title: "Calendar",
			children: [
				{
					type: "time-fact",
					atmosphereUid: "calendar",
					fact: "day",
					not: false,
				},
			],
		});
		source.atmospheres.push({
			uid: "calendar",
			title: "Calendar",
			lighting: DefaultAtmosphereLighting,
		});
		if (ownerKind === "item")
			source.items.water.conditions.push({
				uid: "condition:calendar",
				title: "Calendar",
				root: ruleSet,
			});
		else {
			const space = source.spaces?.[0];
			if (space === undefined) throw new Error("Missing Space fixture");
			space.conditions.push({
				uid: "condition:calendar",
				title: "Calendar",
				root: ruleSet,
			});
		}
		const config = GameConfigSchema.parse(source);
		const repository = await Effect.runPromise(
			createMemoryProjectRepositoryFx({
				projects: [],
			}),
		);
		const created = await Effect.runPromise(
			repository.createProjectFx({
				...studioTestPayload,
				version: {
					major: 1,
					minor: 0,
				},
				config,
			}),
		);
		const saved = serializeGameConfigFn(created.config);
		const candidate = {
			...saved,
			atmospheres: saved.atmospheres.filter(({ uid }) => uid !== "calendar"),
		};
		const path =
			ownerKind === "item"
				? [
						"items",
						"water",
						"conditions",
						source.items.water.conditions.length - 1,
						"root",
						"children",
						0,
						"atmosphereUid",
					]
				: [
						"spaces",
						0,
						"conditions",
						0,
						"root",
						"children",
						0,
						"atmosphereUid",
					];
		await expect(
			Effect.runPromise(
				repository.replaceConfigFx({
					projectId: created.projectId,
					expectedRevision: created.revision,
					config: candidate,
				}),
			),
		).rejects.toThrow(JSON.stringify(path));
		expect(await Effect.runPromise(repository.readProjectFx(created.projectId))).toEqual(
			created,
		);
		if (ownerKind === "item") {
			await expect(
				Effect.runPromise(
					repository.upsertItemFx({
						projectId: created.projectId,
						expectedRevision: created.revision,
						item: {
							...saved.items.water,
							conditions: [
								...timeConditions.conditions,
								{
									uid: "condition:" + "bad",
									title: "Bad",
									root: {
										type: "group" as const,
										operator: "and" as const,
										title: "Bad",
										uid: "bad",
										children: [
											{
												type: "time-fact",
												atmosphereUid: "absent",
												fact: "night",
												not: false,
											},
										],
										not: false,
									},
								},
							],
						},
					}),
				),
			).rejects.toThrow("atmosphereUid");
		}
	}
});
