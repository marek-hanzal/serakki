import { constantConditions } from "~test/condition/support/constantConditions";
import { ProjectSchema } from "~/game-config-source/schema/ProjectSchema";
import { FileSystem, Path } from "effect";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect } from "effect";
import { describe, expect, it } from "@effect/vitest";
import Ajv2020 from "ajv/dist/2020";

import { writeGameProjectJsonSchemaFx } from "~/game-config-source/fx/writeGameProjectJsonSchemaFx";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";

describe("writeGameProjectJsonSchemaFx", () => {
	it.effect("publishes a portable schema that admits current project snapshots", () =>
		Effect.gen(function* () {
			const fileSystem = yield* FileSystem.FileSystem;
			const path = yield* Path.Path;
			const directory = yield* fileSystem.makeTempDirectoryScoped();
			const output = path.join(directory, "schema.json");
			yield* writeGameProjectJsonSchemaFx({
				output,
			});
			const schema = JSON.parse(yield* fileSystem.readFileString(output));
			const validate = new Ajv2020({
				strict: false,
			}).compile(schema);
			const space = {
				atmosphereUid: "atmosphere:default",
				uid: "initial",
				title: "Initial",
				width: 64,
				height: 64,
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
					...constantConditions,
					materials: [],
					atmospheres: [
						{
							lighting: {
								type: "off",
								maxBrightness: 0.9,
								shadowCapacity: 1,
							},
							uid: "atmosphere:default",
							title: "Default",
						},
					],
					cursors: {},
					items: {},
					meta: {
						id: "schema-test",
						title: "Schema test",
						board: {
							width: 64,
							height: 64,
						},
					},
					resources: {
						hero: "hero",
					},
					start: {
						time: 720,
						currentSpaceUid: "home",
						initialSpaceUids: [
							"home",
						],
					},
					spaces: [
						space,
						{
							uid: "home",
							title: "home",
							width: 64,
							height: 64,
							atmosphereUid: "atmosphere:default",
							board: [],
						},
					],
				},
			};
			expect(validate(game), JSON.stringify(validate.errors)).toBe(true);
			game.config.start.initialSpaceUids.push("home");
			expect(ProjectSchema.safeParse(game).success).toBe(false);
			expect(validate(game)).toBe(false);
			expect(
				validate.errors?.some(
					(error) => error.instancePath === "/config/start/initialSpaceUids",
				),
			).toBe(true);
			game.config.start.initialSpaceUids.pop();
			expect(ProjectSchema.safeParse(game).success).toBe(true);
			expect(validate(game)).toBe(true);
			game.config.meta.board.width = 65;
			expect(validate(game)).toBe(false);
			game.config.meta.board.width = 64;
			space.height = 65;
			expect(validate(game)).toBe(false);
		}).pipe(Effect.provide(NodeServices.layer)),
	);
});
