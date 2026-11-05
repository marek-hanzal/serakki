import { FileSystem, Path, Effect } from "effect";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";

import { readGameSourceFilesFx } from "~/game-config-compiler/fx/readGameSourceFilesFx";
import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { ProjectSchema } from "~/game-config-source/schema/ProjectSchema";
import { writeTestGameProjectFx } from "~test/game-directory-support/fx/writeTestGameProjectFx";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";

describe("readGameSourceFilesFx", () => {
	it.effect("admits 64-cell axes and rejects oversized fallback and Space snapshots", () =>
		Effect.gen(function* () {
			const fileSystem = yield* FileSystem.FileSystem;
			const path = yield* Path.Path;
			const input = yield* fileSystem.makeTempDirectoryScoped();
			const projectPath = path.join(input, "project.json");
			const maximum = {
				...studioTestPayload.config,
				meta: {
					...studioTestPayload.config.meta,
					defaultSpaceSize: {
						width: 64,
						height: 64,
					},
				},
				spaces: [
					{
						conditions: [],

						atmosphereUid: "atmosphere:default",
						mask: [],
						uid: "initial",
						title: "Initial",
						width: 64,
						height: 64,
						board: [],
					},
				],
			};
			yield* writeTestGameProjectFx(input, maximum);
			const accepted = yield* readGameSourceFilesFx({
				input,
			});
			expect(accepted.diagnostics).toEqual([]);
			expect(accepted.project?.config.meta.defaultSpaceSize).toEqual(
				maximum.meta.defaultSpaceSize,
			);
			expect(accepted.project?.config.spaces).toEqual(maximum.spaces);
			const source = yield* fileSystem.readFileString(projectPath);
			for (const dimension of [
				65,
				100000,
			]) {
				for (const target of [
					"fallback",
					"template",
				]) {
					const snapshot = JSON.parse(source);
					const board =
						target === "fallback"
							? snapshot.config.meta.defaultSpaceSize
							: snapshot.config.spaces[0];
					board.width = dimension;
					board.height = dimension;
					yield* fileSystem.writeFileString(projectPath, JSON.stringify(snapshot));
					const rejected = yield* readGameSourceFilesFx({
						input,
					});
					expect(rejected.project).toBeUndefined();
					expect(rejected.source).toBeUndefined();
					expect(rejected.diagnostics).toContainEqual(
						expect.objectContaining({
							code: DiagnosticCodeEnumSchema.enum.SourceSchemaInvalid,
							source: projectPath,
							path: [
								"config",
								target === "fallback" ? "meta" : "spaces",
								target === "fallback" ? "defaultSpaceSize" : 0,
								"width",
							],
						}),
					);
				}
			}
		}).pipe(Effect.provide(NodeServices.layer)),
	);

	it.effect(
		"checks snapshot resource inventory without opening bodies and ignores unlisted files",
		() =>
			Effect.gen(function* () {
				const fileSystem = yield* FileSystem.FileSystem;
				const path = yield* Path.Path;
				const input = yield* fileSystem.makeTempDirectoryScoped();
				yield* writeTestGameProjectFx(input, studioTestPayload.config);
				const projectPath = path.join(input, "project.json");
				const project = ProjectSchema.parse(
					JSON.parse(yield* fileSystem.readFileString(projectPath)),
				);
				project.resources.push({
					uid: "missing",
					type: "music",
					title: "Missing music",
				});
				yield* fileSystem.writeFileString(projectPath, JSON.stringify(project));
				yield* fileSystem.remove(path.join(input, "image", "hero.pack.avif"));
				yield* fileSystem.writeFileString(
					path.join(input, "image", "unlisted.avif"),
					"opaque",
				);
				const result = yield* readGameSourceFilesFx({
					input,
				}).pipe(
					Effect.provideService(FileSystem.FileSystem, {
						...fileSystem,
						readFileString: (file, options) =>
							file !== projectPath
								? Effect.die("Body opened during snapshot admission")
								: fileSystem.readFileString(file, options),
						readFile: () => Effect.die("Body opened during snapshot admission"),
					}),
				);
				expect(result.source?.path).toBe(projectPath);
				expect(result.project?.revision).toBe(0);
				expect(result.resources.some(({ uid }) => uid === "unlisted")).toBe(false);
				expect(result.diagnostics).toEqual([
					expect.objectContaining({
						source: projectPath,
						issueCode: "resource-body-missing",
						message: expect.stringContaining("hero.pack.avif"),
					}),
					expect.objectContaining({
						source: projectPath,
						issueCode: "resource-body-missing",
					}),
				]);
			}).pipe(Effect.provide(NodeServices.layer)),
	);

	it.effect("reports malformed and invalid complete snapshots at project.json", () =>
		Effect.gen(function* () {
			const fileSystem = yield* FileSystem.FileSystem;
			const path = yield* Path.Path;
			const input = yield* fileSystem.makeTempDirectoryScoped();
			const projectPath = path.join(input, "project.json");
			for (const [source, code] of [
				[
					"{ nope",
					DiagnosticCodeEnumSchema.enum.SourceJsonInvalid,
				],
				[
					JSON.stringify({
						unexpected: true,
					}),
					DiagnosticCodeEnumSchema.enum.SourceSchemaInvalid,
				],
			]) {
				yield* fileSystem.writeFileString(projectPath, source);
				const result = yield* readGameSourceFilesFx({
					input,
				});
				expect(result.source).toBeUndefined();
				expect(result.diagnostics).toEqual(
					expect.arrayContaining([
						expect.objectContaining({
							code,
							source: projectPath,
						}),
					]),
				);
			}
		}).pipe(Effect.provide(NodeServices.layer)),
	);
});
