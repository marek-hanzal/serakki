import { LineSchema } from "~/production-line/schema/LineSchema";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { validateConfigReferencesFn } from "~/game-config-validation/fn/validateConfigReferencesFn";
import { createMemoryProjectRepositoryFx } from "~/project-authoring/fx/createMemoryProjectRepositoryFx";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";

// An Item or Space Reaction must not smuggle a dangling saved assignment past core admission.
it("guards Atmosphere Outcome references in Item and Space Lines without clearing the explicit choice", async () => {
	for (const owner of [
		"item",
		"space",
	] as const) {
		const source = structuredClone(studioTestPayload.config);
		source.atmospheres.push({
			...source.atmospheres[0]!,
			uid: "choice",
			title: "Choice",
		});
		const line = LineSchema.parse({
			uid: "atmosphere-choice",
			title: "Select Atmosphere",
			input: [],
			outcome: {
				type: "roll-set",
				sets: [
					{
						type: "roll",
						weight: 1,
						roll: [
							{
								chance: 1 as const,
								outcome: [
									{
										type: "atmosphere" as const,
										atmosphereUid: "choice",
									},
								],
							},
						],
					},
				],
			},
		});
		if (owner === "item")
			source.items.water.reactions = [
				{
					uid: "react",
					title: "React",
					conditionUid: "condition:daytime",
					lines: [
						{
							line,
							weight: 1,
						},
					],
				},
			];
		else {
			const room = source.spaces[0]!;
			room.reactions = [
				{
					uid: "react",
					title: "React",
					conditionUid: "condition:daytime",
					lines: [
						{
							line,
							weight: 1,
						},
					],
				},
			];
			room.conditions = source.items.water.conditions;
		}
		const config = GameConfigSchema.parse(source);
		const repository = await Effect.runPromise(
			createMemoryProjectRepositoryFx({
				projects: [],
			}),
		);
		const saved = await Effect.runPromise(
			repository.createProjectFx({
				...studioTestPayload,
				version: {
					major: 1,
					minor: 0,
				},
				config,
			}),
		);
		const candidate = {
			...serializeGameConfigFn(saved.config),
			atmospheres: config.atmospheres.filter(({ uid }) => uid !== "choice"),
		};
		const path =
			owner === "item"
				? "items.water.reactions.0.lines.0.line.outcome.sets.0.roll.0.outcome.0.atmosphereUid"
				: "spaces.0.reactions.0.lines.0.line.outcome.sets.0.roll.0.outcome.0.atmosphereUid";
		const diagnostics = validateConfigReferencesFn({
			config: prepareGameConfigFn(GameConfigSchema.parse(candidate)),
			provenance: {
				itemSourceById: new Map([
					[
						"water",
						"project.json",
					],
				]),
				spaces: "project.json",
			},
		});
		expect(diagnostics).toContainEqual(
			expect.objectContaining({
				reference: "atmosphere",
				referenceId: "choice",
				path: path.split(".").map((part) => (/^\d+$/.test(part) ? Number(part) : part)),
				source: "project.json",
			}),
		);
		await expect(
			Effect.runPromise(
				repository.replaceConfigFx({
					projectId: saved.projectId,
					expectedRevision: saved.revision,
					config: candidate,
				}),
			),
		).rejects.toThrow("atmosphereUid");
		expect(await Effect.runPromise(repository.readProjectFx(saved.projectId))).toEqual(saved);
		await expect(
			Effect.runPromise(
				repository.createProjectFx({
					...studioTestPayload,
					config: GameConfigSchema.parse(candidate),
					version: {
						major: 1,
						minor: 0,
					},
				}),
			),
		).rejects.toThrow("atmosphereUid");
	}
});
