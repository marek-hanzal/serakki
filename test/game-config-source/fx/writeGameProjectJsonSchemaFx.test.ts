import { FileSystem, Path } from "effect";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect } from "effect";
import { describe, expect, it } from "@effect/vitest";
import Ajv2020 from "ajv/dist/2020";

import { writeGameProjectJsonSchemaFx } from "~/game-config-source/fx/writeGameProjectJsonSchemaFx";
import { ProjectSchema } from "~/game-config-source/schema/ProjectSchema";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";

describe("writeGameProjectJsonSchemaFx", () => {
	it.effect("preserves Config admission constraints in the actual portable schema file", () =>
		Effect.gen(function* () {
			const fileSystem = yield* FileSystem.FileSystem;
			const path = yield* Path.Path;
			const directory = yield* fileSystem.makeTempDirectoryScoped();
			const output = path.join(directory, "schema.json");
			yield* writeGameProjectJsonSchemaFx({
				output,
			});
			const schema = JSON.parse(yield* fileSystem.readFileString(output));
			expect(schema.properties.config.properties.templates).toMatchObject({
				"x-serakki-canonical-validation": [
					"unique-template-uids",
				],
			});
			expect(schema.$defs.StartSchema.properties.spaces).toMatchObject({
				"x-serakki-canonical-validation": [
					"unique-initial-spaces",
				],
			});
			expect(schema.$defs.QuantitySchema).toMatchObject({
				"x-serakki-canonical-validation": [
					"quantity-bound-ordering",
				],
			});
			const validate = new Ajv2020({
				strict: false,
			}).compile(schema);
			const template = {
				uid: "initial",
				title: "Initial",
				width: 1,
				height: 1,
				board: [],
			};
			const game = {
				serakki: SerakkiAppVersion,
				revision: 0,
				resources: [],
				notes: {},
				version: {
					major: 1,
					minor: 0,
				},
				config: {
					items: {},
					meta: {
						runtime: "mini",
						id: "schema-test",
						title: "Schema test",
						board: {
							width: 1,
							height: 1,
						},
					},
					resources: {
						hero: "hero",
					},
					start: {
						currentSpace: 0,
						spaces: [],
					},
					templates: [
						template,
					],
				},
			};
			expect(ProjectSchema.safeParse(game).success).toBe(true);
			expect(validate(game), JSON.stringify(validate.errors)).toBe(true);
			const duplicate = {
				...game,
				config: {
					...game.config,
					templates: [
						template,
						{
							...template,
							title: "Other",
						},
					],
				},
			};
			// UID uniqueness is canonical even when complete Template objects differ.
			expect(validate(duplicate), JSON.stringify(validate.errors)).toBe(true);
			expect(ProjectSchema.safeParse(duplicate).success).toBe(false);
			const music = {
				...game,
				config: {
					...game.config,
					music: {
						playlist: [
							"track",
							"track",
						],
					},
				},
			};
			expect(validate(music), JSON.stringify(validate.errors)).toBe(false);
		}).pipe(Effect.provide(NodeServices.layer)),
	);
});
