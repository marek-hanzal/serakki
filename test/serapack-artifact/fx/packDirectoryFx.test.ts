import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect, FileSystem, Path } from "effect";
import { describe, expect, it } from "@effect/vitest";
import sharp from "sharp";

import { decodeTestSerapackPayloadFx } from "~test/serapack-support/fx/testSerapackCodecFx";
import { decodeTestSerapackEnvelopeFx } from "~test/serapack-support/fx/testSerapackCodecFx";
import { packDirectoryFx } from "~/serapack-artifact/fx/packDirectoryFx";
import { readSerapackFileLayoutFx } from "~/serapack-artifact/fx/readSerapackFileLayoutFx";
import { extractSerapackFileFx } from "~/serapack-admission/fx/extractSerapackFileFx";
import {
	assetAvif,
	musicOgg,
	sfxOgg,
	writeGameProjectFixtureFx,
} from "./packDirectoryFx.test/gameProjectFixture";

describe("packDirectoryFx game-project contract", () => {
	it.effect("rejects a build with no template assigned to the initial space", () =>
		Effect.gen(function* () {
			const fileSystem = yield* FileSystem.FileSystem;
			const path = yield* Path.Path;
			const input = yield* writeGameProjectFixtureFx();
			const gamePath = path.join(input, "game.json");
			const game = JSON.parse(yield* fileSystem.readFileString(gamePath));
			yield* fileSystem.writeFileString(
				gamePath,
				JSON.stringify({
					...game,
					start: {
						currentSpace: 0,
						spaces: [],
					},
				}),
			);
			const result = yield* Effect.result(
				packDirectoryFx({
					input,
				}),
			);
			expect(result).toMatchObject({
				_tag: "Failure",
				failure: {
					_tag: "GameValidationError",
					diagnostics: expect.arrayContaining([
						expect.objectContaining({
							failureTag: "InitialSpaceUnassigned",
						}),
					]),
				},
			});
		}).pipe(Effect.provide(NodeServices.layer)),
	);

	it.effect("preserves independent template dimensions and placements in the packed config", () =>
		Effect.gen(function* () {
			const fileSystem = yield* FileSystem.FileSystem;
			const path = yield* Path.Path;
			const input = yield* writeGameProjectFixtureFx();
			const gamePath = path.join(input, "game.json");
			const game = JSON.parse(yield* fileSystem.readFileString(gamePath));
			const templates = [
				{
					uid: "template",
					title: "The End",
					width: 8,
					height: 3,
					board: [
						{
							x: 7,
							y: 2,
							itemUid: "portal",
						},
					],
				},
			];
			yield* fileSystem.writeFileString(
				gamePath,
				JSON.stringify({
					...game,
					start: {
						...game.start,
						spaces: [
							{
								space: 0,
								templateUid: "template",
							},
						],
					},
					templates,
				}),
			);
			const packed = yield* packDirectoryFx({
				input,
			});
			const envelope = yield* decodeTestSerapackEnvelopeFx(
				yield* fileSystem.readFile(packed.serapack),
			);
			const payload = yield* decodeTestSerapackPayloadFx(envelope.payload);
			expect(payload.config.templates).toEqual(templates);
			expect(payload.config.meta.board).toEqual({
				width: 2,
				height: 2,
			});
			expect(payload.config.start).toEqual({
				...game.start,
				spaces: [
					{
						space: 0,
						templateUid: "template",
					},
				],
			});
		}).pipe(Effect.provide(NodeServices.layer)),
	);

	it.effect("stamps the source revision so a new revision changes the package identity", () =>
		Effect.gen(function* () {
			const fileSystem = yield* FileSystem.FileSystem;
			const path = yield* Path.Path;
			const input = yield* writeGameProjectFixtureFx();
			const before = yield* packDirectoryFx({
				input,
			});
			const beforeLayout = yield* readSerapackFileLayoutFx(before.serapack);
			yield* fileSystem.writeFileString(
				path.join(input, "project.json"),
				JSON.stringify({
					serakki: beforeLayout.manifest.serakki,
					revision: 2,
				}),
			);
			const after = yield* packDirectoryFx({
				input,
			});
			expect(after.contentHash).not.toBe(before.contentHash);
			expect((yield* readSerapackFileLayoutFx(after.serapack)).manifest.projectRevision).toBe(
				2,
			);
		}).pipe(Effect.provide(NodeServices.layer)),
	);

	it.effect(
		"preserves all packed sidecars through extraction and hashes title edits without changing bodies",
		() =>
			Effect.gen(function* () {
				const fileSystem = yield* FileSystem.FileSystem;
				const path = yield* Path.Path;
				const input = yield* writeGameProjectFixtureFx();
				const before = yield* packDirectoryFx({
					input,
				});
				const beforeEnvelope = yield* decodeTestSerapackEnvelopeFx(
					yield* fileSystem.readFile(before.serapack),
				);
				const beforePayload = yield* decodeTestSerapackPayloadFx(beforeEnvelope.payload);
				for (const relative of [
					"image/hero.json",
					"artwork/item-water.json",
					"music/theme.json",
					"sfx/job-start.json",
				])
					yield* fileSystem.writeFileString(
						path.join(input, relative),
						JSON.stringify({
							title: `${relative} — Nový název`,
						}),
					);
				const after = yield* packDirectoryFx({
					input,
				});
				const afterEnvelope = yield* decodeTestSerapackEnvelopeFx(
					yield* fileSystem.readFile(after.serapack),
				);
				expect(afterEnvelope.payload).not.toEqual(beforeEnvelope.payload);
				expect(after.contentHash).not.toBe(before.contentHash);
				const afterPayload = yield* decodeTestSerapackPayloadFx(afterEnvelope.payload);
				expect(afterPayload.config).toEqual(beforePayload.config);
				expect(
					afterPayload.resources.map(({ metadata: _metadata, ...body }) => body),
				).toEqual(beforePayload.resources.map(({ metadata: _metadata, ...body }) => body));
				const extracted = yield* extractSerapackFileFx({
					serapackPath: after.serapack,
					outputRoot: yield* fileSystem.makeTempDirectory(),
				});
				for (const resource of extracted.resources) {
					expect(resource.metadata).toEqual({
						title: `${resource.type}/${resource.uid}.json — Nový název`,
					});
					const packed = afterPayload.resources.find(({ uid }) => uid === resource.uid);
					expect(resource.metadata).toEqual(packed?.metadata);
					expect(Uint8Array.from(yield* fileSystem.readFile(resource.path))).toEqual(
						packed?.bytes,
					);
				}
			}).pipe(Effect.provide(NodeServices.layer)),
	);

	it.effect("rejects missing metadata even for Music excluded from the playlist", () =>
		Effect.gen(function* () {
			const fileSystem = yield* FileSystem.FileSystem;
			const path = yield* Path.Path;
			const input = yield* writeGameProjectFixtureFx();
			yield* fileSystem.remove(path.join(input, "music", "unused-theme.json"));
			const result = yield* Effect.result(
				packDirectoryFx({
					input,
				}),
			);
			expect(result).toMatchObject({
				_tag: "Failure",
				failure: {
					_tag: "GameValidationError",
					diagnostics: expect.arrayContaining([
						expect.objectContaining({
							issueCode: "resource-metadata-missing",
							source: expect.stringMatching(/unused-theme\.json$/),
						}),
					]),
				},
			});
		}).pipe(Effect.provide(NodeServices.layer)),
	);

	it.effect("derives package identity from a portable game project", () =>
		Effect.gen(function* () {
			const fileSystem = yield* FileSystem.FileSystem;
			const input = yield* writeGameProjectFixtureFx();
			const result = yield* packDirectoryFx({
				input,
			});
			const layout = yield* readSerapackFileLayoutFx(result.serapack);
			expect(layout.manifest.projectRevision).toBe(1);
			const serapack = yield* fileSystem.readFile(result.serapack);
			const envelope = yield* decodeTestSerapackEnvelopeFx(serapack);
			const payload = yield* decodeTestSerapackPayloadFx(envelope.payload);
			expect(result).toMatchObject({
				filename: "project-game.serapack",
				packageId: "project-game",
				version: "2.3",
				json: 3,
				resources: 4,
			});
			expect(payload).toMatchObject({
				version: "2.3",
				config: {
					meta: {
						id: "project-game",
					},
				},
			});
			const hero = payload.resources.find(({ uid }) => uid === "hero");
			const itemWater = payload.resources.find(({ uid }) => uid === "item-water");
			if (itemWater === undefined) throw new Error("Missing packed item-water asset.");
			if (hero === undefined) throw new Error("Missing packed hero image.");
			expect(hero).toMatchObject({
				uid: "hero",
				type: "image",
			});
			expect(yield* Effect.promise(() => sharp(hero.bytes).metadata())).toMatchObject({
				format: "heif",
				compression: "av1",
				width: 512,
				height: 128,
				hasAlpha: true,
			});
			const heroPixels = yield* Effect.promise(() =>
				sharp(hero.bytes).ensureAlpha().raw().toBuffer(),
			);
			expect(heroPixels[3]).toBeGreaterThanOrEqual(127);
			expect(heroPixels[3]).toBeLessThanOrEqual(129);
			expect(payload.resources).toContainEqual({
				uid: "theme",
				type: "music",
				bytes: musicOgg,
				metadata: {
					title: "Editor-only Dusty Plains",
				},
			});
			expect(payload.resources.some(({ uid }) => uid === "unused-theme")).toBe(false);
			expect(payload.resources).toContainEqual({
				uid: "job-start",
				type: "sfx",
				bytes: sfxOgg,
				metadata: {
					title: "Editor-only Workshop Bell",
				},
			});
			expect(itemWater).toMatchObject({
				uid: "item-water",
				type: "artwork",
			});
			expect(itemWater.bytes).not.toEqual(assetAvif);
			const normalized = yield* Effect.promise(() =>
				sharp(itemWater.bytes).raw().toBuffer({
					resolveWithObject: true,
				}),
			);
			expect(normalized.info).toMatchObject({
				width: 512,
				height: 512,
				channels: 4,
				hasAlpha: true,
			});
			expect(normalized.data[3]).toBeGreaterThanOrEqual(127);
			expect(normalized.data[3]).toBeLessThanOrEqual(129);
			expect(payload.config).not.toHaveProperty("serapack");
			expect(payload.config.items.water?.artwork.scale).toBe(0.65);
			expect(payload.config.items.portal?.artwork.scale).toBe(1);
			expect(payload.config.items.portal).toMatchObject({
				lines: [
					{
						uid: "travel",
						title: "Travel",
						description: "Travel",
						default: true,
						runtimeMs: 0,
						input: [],
						rules: [],
						outcome: [
							{
								rules: [],
								roll: [
									{
										type: "guaranteed",
										outcome: [
											{
												type: "space",
												space: 9,
												rules: [],
											},
										],
									},
								],
							},
						],
					},
				],
			});
		}).pipe(Effect.provide(NodeServices.layer)),
	);

	it.effect("rejects a directory without the required project marker", () =>
		Effect.gen(function* () {
			const fileSystem = yield* FileSystem.FileSystem;
			const path = yield* Path.Path;
			const input = yield* writeGameProjectFixtureFx();
			yield* fileSystem.remove(path.join(input, "project.json"));
			const result = yield* Effect.result(
				packDirectoryFx({
					input,
				}),
			);

			expect(result).toMatchObject({
				_tag: "Failure",
				failure: {
					_tag: "GameValidationError",
					diagnostics: expect.arrayContaining([
						expect.objectContaining({
							issueCode: "game-project-manifest-missing",
							source: expect.stringMatching(/project\.json$/),
						}),
					]),
				},
			});
		}).pipe(Effect.provide(NodeServices.layer)),
	);

	it.effect("rejects an invalid project manifest", () =>
		Effect.gen(function* () {
			const fileSystem = yield* FileSystem.FileSystem;
			const path = yield* Path.Path;
			const input = yield* writeGameProjectFixtureFx();
			yield* fileSystem.writeFileString(
				path.join(input, "project.json"),
				JSON.stringify({
					unknown: true,
				}),
			);
			const result = yield* Effect.result(
				packDirectoryFx({
					input,
				}),
			);

			expect(result).toMatchObject({
				_tag: "Failure",
				failure: {
					_tag: "GameValidationError",
					diagnostics: expect.arrayContaining([
						expect.objectContaining({
							source: expect.stringMatching(/project\.json$/),
						}),
					]),
				},
			});
		}).pipe(Effect.provide(NodeServices.layer)),
	);

	it.effect("rejects a stale project schema", () =>
		Effect.gen(function* () {
			const fileSystem = yield* FileSystem.FileSystem;
			const path = yield* Path.Path;
			const input = yield* writeGameProjectFixtureFx();
			yield* fileSystem.writeFileString(path.join(input, "schema.json"), "{}");
			const result = yield* Effect.result(
				packDirectoryFx({
					input,
				}),
			);

			expect(result).toMatchObject({
				_tag: "Failure",
				failure: {
					_tag: "GameValidationError",
					diagnostics: expect.arrayContaining([
						expect.objectContaining({
							source: expect.stringMatching(/schema\.json$/),
						}),
					]),
				},
			});
		}).pipe(Effect.provide(NodeServices.layer)),
	);

	it.effect("rejects an item file whose filename does not match its UID", () =>
		Effect.gen(function* () {
			const fileSystem = yield* FileSystem.FileSystem;
			const path = yield* Path.Path;
			const input = yield* writeGameProjectFixtureFx();
			const itemDirectory = path.join(input, "items");
			yield* fileSystem.rename(
				path.join(itemDirectory, "water.json"),
				path.join(itemDirectory, "wrong.json"),
			);
			const result = yield* Effect.result(
				packDirectoryFx({
					input,
				}),
			);

			expect(result).toMatchObject({
				_tag: "Failure",
				failure: {
					_tag: "GameValidationError",
					diagnostics: expect.arrayContaining([
						expect.objectContaining({
							message: expect.stringContaining("requires filename"),
							source: expect.stringMatching(/wrong\.json$/),
						}),
					]),
				},
			});
		}).pipe(Effect.provide(NodeServices.layer)),
	);
});
