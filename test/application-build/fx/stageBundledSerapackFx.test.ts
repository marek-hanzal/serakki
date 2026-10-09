import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect, FileSystem, Path } from "effect";
import { describe, expect, it, vi } from "vitest";
import { match } from "ts-pattern";
import { stageBundledSerapackFx } from "~/application-build/fx/stageBundledSerapackFx";
import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import {
	createTestSerapack,
	testSerapackConfig,
} from "~test/serapack-support/fx/createTestSerapack";
import { packDirectoryFx } from "~/serapack-artifact/fx/packDirectoryFx";
import { createSerapackDistributionChannelFn } from "~/serapack-artifact/fn/createSerapackDistributionChannelFn";
import * as provenanceVerifier from "~/serapack-artifact/fx/verifySerapackFileProvenanceFx";
import { writeGameProjectFixtureFx } from "~test/serapack-artifact/fx/packDirectoryFx.test/gameProjectFixture";

const runFn = <A, E>(effect: Effect.Effect<A, E, FileSystem.FileSystem | Path.Path>) =>
	Effect.runPromise(effect.pipe(Effect.provide(NodeServices.layer)));

describe("bundled Serapack publication", () => {
	it("applies its explicit release trust policy only after canonical configuration admission", async () => {
		const channel = createSerapackDistributionChannelFn({
			issuer: "https://issuer.example",
			workflow: "https://github.com/example/game/.github/workflows/release.yml",
		});
		// Signature verification has its own suite; this boundary owns the selected host trust policy.
		const verifyProvenanceFx = vi
			.spyOn(provenanceVerifier, "verifySerapackFileProvenanceWithFx")
			.mockImplementation(({ channel: selectedChannel }) =>
				Effect.succeed({
					type: selectedChannel === channel ? "official" : "community",
				} as const),
			);
		try {
			await runFn(
				Effect.scoped(
					Effect.gen(function* () {
						const fs = yield* FileSystem.FileSystem;
						const path = yield* Path.Path;
						const root = yield* fs.makeTempDirectoryScoped();
						const source = path.join(root, "source.serapack");
						const outputDirectory = path.join(root, "bundle");
						const request = {
							source,
							outputDirectory,
							runtime: "game" as const,
							expectedProvenance: "official" as const,
							channel,
						};
						yield* fs.writeFile(
							source,
							createTestSerapack({
								...testSerapackConfig,
								resources: {
									hero: "missing",
								},
							}),
						);
						expect(yield* Effect.result(stageBundledSerapackFx(request))).toMatchObject(
							{
								_tag: "Failure",
								failure: {
									_tag: "GameValidationError",
								},
							},
						);
						expect(verifyProvenanceFx).not.toHaveBeenCalled();
						expect(yield* fs.readDirectory(outputDirectory)).toEqual([]);

						const bytes = createTestSerapack();
						yield* fs.writeFile(source, bytes);
						const staged = yield* stageBundledSerapackFx(request);
						expect(new Uint8Array(yield* fs.readFile(staged))).toEqual(bytes);
						expect(verifyProvenanceFx).toHaveBeenCalledTimes(1);
					}),
				),
			);
		} finally {
			verifyProvenanceFx.mockRestore();
		}
	});

	it("rejects a Game default bundle for Mini before publishing the fixed slot", async () => {
		await runFn(
			Effect.scoped(
				Effect.gen(function* () {
					const fs = yield* FileSystem.FileSystem;
					const path = yield* Path.Path;
					const sourceRoot = yield* fs.makeTempDirectoryScoped();
					const source = path.join(sourceRoot, "game.serapack");
					yield* fs.writeFile(
						source,
						createTestSerapack({
							...testSerapackConfig,
							meta: {
								...testSerapackConfig.meta,
								runtime: "game",
							},
						}),
					);
					const staging = yield* fs.makeTempDirectoryScoped();
					yield* fs.writeFileString(path.join(staging, "old.serapack"), "stale bytes");
					const result = yield* Effect.result(
						stageBundledSerapackFx({
							source,
							outputDirectory: staging,
							runtime: "mini",
							expectedProvenance: "community",
							channel: null,
						}),
					);
					expect(result).toMatchObject({
						_tag: "Failure",
						failure: {
							_tag: "SerapackRuntimeIncompatibleError",
						},
					});
					expect(yield* fs.readDirectory(staging)).toEqual([]);
				}),
			),
		);
	});

	it("publishes only the selected immutable bytes in the fixed bundled slot", async () => {
		await runFn(
			Effect.scoped(
				Effect.gen(function* () {
					const fs = yield* FileSystem.FileSystem;
					const path = yield* Path.Path;
					const project = yield* writeGameProjectFixtureFx();
					const packed = yield* packDirectoryFx({
						input: project,
					});
					const staging = yield* fs.makeTempDirectoryScoped();
					yield* fs.writeFileString(
						path.join(staging, "previous-game.serapack"),
						"stale bytes",
					);
					const renamedSource = path.join(project, "unrelated-location.serapack");
					yield* fs.copyFile(packed.serapack, renamedSource);
					const target = yield* stageBundledSerapackFx({
						runtime: "game",
						source: renamedSource,
						outputDirectory: staging,
						expectedProvenance: "community",
						channel: null,
					});
					expect(path.basename(target)).toBe("game.serapack");
					expect(yield* fs.readDirectory(staging)).toEqual([
						"game.serapack",
					]);
					expect(yield* fs.readFile(target)).toEqual(yield* fs.readFile(packed.serapack));
				}),
			),
		);
	});

	it("rejects unsigned release content and leaves no older distribution or partial artifact", async () => {
		await runFn(
			Effect.scoped(
				Effect.gen(function* () {
					const fs = yield* FileSystem.FileSystem;
					const path = yield* Path.Path;
					const project = yield* writeGameProjectFixtureFx();
					const packed = yield* packDirectoryFx({
						input: project,
					});
					const staging = yield* fs.makeTempDirectoryScoped();
					yield* fs.writeFileString(path.join(staging, "old.serapack"), "stale bytes");
					const result = yield* Effect.result(
						stageBundledSerapackFx({
							runtime: "game",
							source: packed.serapack,
							outputDirectory: staging,
							expectedProvenance: "official",
							channel: createSerapackDistributionChannelFn({
								issuer: "https://issuer.example",
								workflow:
									"https://github.com/example/game/.github/workflows/release.yml",
							}),
						}),
					);
					expect(result._tag).toBe("Failure");
					expect(yield* fs.readDirectory(staging)).toEqual([]);
				}),
			),
		);
	});

	it("rejects Official staging without a release channel before reading content and clears stale bytes", async () => {
		await runFn(
			Effect.scoped(
				Effect.gen(function* () {
					const fs = yield* FileSystem.FileSystem;
					const path = yield* Path.Path;
					const staging = yield* fs.makeTempDirectoryScoped();
					yield* fs.writeFileString(path.join(staging, "old.serapack"), "stale bytes");
					const result = yield* Effect.result(
						stageBundledSerapackFx({
							runtime: "game",
							source: path.join(staging, "missing.serapack"),
							outputDirectory: staging,
							expectedProvenance: "official",
							channel: null,
						}),
					);
					expect(result).toMatchObject({
						_tag: "Failure",
						failure: new Error(
							"Official staging requires a configured release channel.",
						),
					});
					expect(yield* fs.readDirectory(staging)).toEqual([]);
				}),
			),
		);
	});
});

const createAdditionalFixtureFx = Effect.fn("createAdditionalFixtureFx")(function* () {
	const fs = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const root = yield* fs.makeTempDirectoryScoped();
	const source = path.join(root, "default.serapack");
	const mini = path.join(root, "tiny-world.serapack");
	const game = path.join(root, "Creative-Board.serapack");
	const defaultBytes = createTestSerapack({
		...testSerapackConfig,
		meta: {
			...testSerapackConfig.meta,
			runtime: "game",
			id: "game:default",
		},
	});
	const miniBytes = createTestSerapack(testSerapackConfig, "game:mini");
	const gameBytes = createTestSerapack({
		...testSerapackConfig,
		meta: {
			...testSerapackConfig.meta,
			runtime: "game",
			id: "game:extra",
		},
	});
	yield* fs.writeFile(source, defaultBytes);
	yield* fs.writeFile(mini, miniBytes);
	yield* fs.writeFile(game, gameBytes);
	const staging = yield* fs.makeTempDirectoryScoped();
	yield* fs.writeFileString(path.join(staging, "old.serapack"), "stale bytes");
	return {
		root,
		source,
		mini,
		game,
		staging,
		defaultBytes,
		miniBytes,
		gameBytes,
	};
});

describe("additional bundled archive admission", () => {
	it("publishes arbitrary Game and Mini archives beside the fixed default with their exact bytes", async () => {
		await runFn(
			Effect.scoped(
				Effect.gen(function* () {
					const fs = yield* FileSystem.FileSystem;
					const path = yield* Path.Path;
					const fixture = yield* createAdditionalFixtureFx();
					const target = yield* stageBundledSerapackFx({
						source: fixture.source,
						additional: [
							fixture.mini,
							fixture.game,
						],
						outputDirectory: fixture.staging,
						runtime: "game",
						expectedProvenance: "community",
						channel: null,
					});
					expect(target).toBe(path.join(fixture.staging, "game.serapack"));
					expect((yield* fs.readDirectory(fixture.staging)).sort()).toEqual([
						"Creative-Board.serapack",
						"game.serapack",
						"tiny-world.serapack",
					]);
					expect(new Uint8Array(yield* fs.readFile(target))).toEqual(
						fixture.defaultBytes,
					);
					expect(
						new Uint8Array(
							yield* fs.readFile(path.join(fixture.staging, "tiny-world.serapack")),
						),
					).toEqual(fixture.miniBytes);
					expect(
						new Uint8Array(
							yield* fs.readFile(
								path.join(fixture.staging, "Creative-Board.serapack"),
							),
						),
					).toEqual(fixture.gameBytes);
				}),
			),
		);
	});

	it.each([
		"invalid envelope",
		"invalid config",
		"duplicate ID",
		"reserved default",
		"case-only reserved default",
		"filename collision",
		"case-only filename collision",
		"wrong extension",
	] as const)(
		"rejects the second additional archive with %s and leaves no staging distribution",
		async (reason) => {
			await runFn(
				Effect.scoped(
					Effect.gen(function* () {
						const fs = yield* FileSystem.FileSystem;
						const path = yield* Path.Path;
						const fixture = yield* createAdditionalFixtureFx();
						const invalid = match(reason)
							.with("invalid envelope", () => ({
								path: fixture.mini,
								bytes: new TextEncoder().encode("broken"),
							}))
							.with("invalid config", () => {
								const bytes = Buffer.from(fixture.miniBytes);
								const offset = bytes.indexOf('"runtime":"mini"');
								expect(offset).toBeGreaterThanOrEqual(0);
								bytes.write('"runtime":"nope"', offset);
								return {
									path: fixture.mini,
									bytes,
								};
							})
							.with("duplicate ID", () => ({
								path: fixture.mini,
								bytes: createTestSerapack(testSerapackConfig, "game:extra"),
							}))
							.with("reserved default", () => ({
								path: path.join(fixture.root, "game.serapack"),
								bytes: fixture.miniBytes,
							}))
							.with("case-only reserved default", () => ({
								path: path.join(fixture.root, "GAME.serapack"),
								bytes: fixture.miniBytes,
							}))
							.with("wrong extension", () => ({
								path: path.join(fixture.root, "notes.txt"),
								bytes: fixture.miniBytes,
							}))
							.with("filename collision", () => ({
								path: path.join(fixture.root, "other", "Creative-Board.serapack"),
								bytes: fixture.miniBytes,
							}))
							.with("case-only filename collision", () => ({
								path: path.join(fixture.root, "other", "creative-board.serapack"),
								bytes: fixture.miniBytes,
							}))
							.exhaustive();
						yield* fs.makeDirectory(path.dirname(invalid.path), {
							recursive: true,
						});
						yield* fs.writeFile(invalid.path, invalid.bytes);
						const result = yield* Effect.result(
							stageBundledSerapackFx({
								source: fixture.source,
								additional: [
									fixture.game,
									invalid.path,
								],
								outputDirectory: fixture.staging,
								runtime: "game",
								expectedProvenance: "community",
								channel: null,
							}),
						);
						expect(result._tag).toBe("Failure");
						expect(yield* fs.readDirectory(fixture.staging)).toEqual([]);
					}),
				),
			);
		},
	);

	it.each([
		"default",
		"additional",
	] as const)(
		"rejects invalid Resource references in the %s archive before publishing any bundle",
		async (slot) => {
			await runFn(
				Effect.scoped(
					Effect.gen(function* () {
						const fs = yield* FileSystem.FileSystem;
						const fixture = yield* createAdditionalFixtureFx();
						yield* fs.writeFile(
							slot === "default" ? fixture.source : fixture.mini,
							createTestSerapack({
								...testSerapackConfig,
								resources: {
									hero: "missing",
								},
							}),
						);
						const result = yield* Effect.result(
							stageBundledSerapackFx({
								source: fixture.source,
								additional: [
									fixture.game,
									fixture.mini,
								],
								outputDirectory: fixture.staging,
								runtime: "game",
								expectedProvenance: "community",
								channel: null,
							}),
						);
						expect(result).toMatchObject({
							_tag: "Failure",
							failure: {
								_tag: "GameValidationError",
								diagnostics: expect.arrayContaining([
									expect.objectContaining({
										code: DiagnosticCodeEnumSchema.enum.ResourceMissing,
										resourceUid: "missing",
									}),
								]),
							},
						});
						expect(yield* fs.readDirectory(fixture.staging)).toEqual([]);
					}),
				),
			);
		},
	);

	it("rejects schema-valid additional configuration with invalid initial-space semantics", async () => {
		await runFn(
			Effect.scoped(
				Effect.gen(function* () {
					const fs = yield* FileSystem.FileSystem;
					const fixture = yield* createAdditionalFixtureFx();
					yield* fs.writeFile(
						fixture.mini,
						createTestSerapack({
							...testSerapackConfig,
							start: {
								currentSpace: 0,
								spaces: [],
							},
						}),
					);
					const result = yield* Effect.result(
						stageBundledSerapackFx({
							source: fixture.source,
							additional: [
								fixture.game,
								fixture.mini,
							],
							outputDirectory: fixture.staging,
							runtime: "game",
							expectedProvenance: "community",
							channel: null,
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
					expect(yield* fs.readDirectory(fixture.staging)).toEqual([]);
				}),
			),
		);
	});

	it("applies the compiled Mini runtime to additional archives as well as the default", async () => {
		await runFn(
			Effect.scoped(
				Effect.gen(function* () {
					const fs = yield* FileSystem.FileSystem;
					const fixture = yield* createAdditionalFixtureFx();
					yield* fs.writeFile(
						fixture.source,
						createTestSerapack(testSerapackConfig, "game:default"),
					);
					const result = yield* Effect.result(
						stageBundledSerapackFx({
							source: fixture.source,
							additional: [
								fixture.game,
							],
							outputDirectory: fixture.staging,
							runtime: "mini",
							expectedProvenance: "community",
							channel: null,
						}),
					);
					expect(result).toMatchObject({
						_tag: "Failure",
						failure: {
							_tag: "SerapackRuntimeIncompatibleError",
						},
					});
					expect(yield* fs.readDirectory(fixture.staging)).toEqual([]);
				}),
			),
		);
	});
});
