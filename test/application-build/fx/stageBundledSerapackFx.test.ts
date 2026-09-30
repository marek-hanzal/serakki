import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect, FileSystem, Path } from "effect";
import { describe, expect, it } from "vitest";
import { stageBundledSerapackFx } from "~/application-build/fx/stageBundledSerapackFx";
import { packDirectoryFx } from "~/serapack-artifact/fx/packDirectoryFx";
import { createSerapackDistributionChannelFn } from "~/serapack-artifact/fn/createSerapackDistributionChannelFn";
import { writeGameProjectFixtureFx } from "~test/serapack-artifact/fx/packDirectoryFx.test/gameProjectFixture";

const runFn = <A, E>(effect: Effect.Effect<A, E, FileSystem.FileSystem | Path.Path>) =>
	Effect.runPromise(effect.pipe(Effect.provide(NodeServices.layer)));

describe("bundled Serapack publication", () => {
	it("publishes only the selected immutable bytes under their metadata identity", async () => {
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
						source: renamedSource,
						outputDirectory: staging,
						expectedProvenance: "community",
						channel: null,
					});
					expect(path.basename(target)).toBe("project-game.serapack");
					expect(yield* fs.readDirectory(staging)).toEqual([
						"project-game.serapack",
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
