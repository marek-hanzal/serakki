import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Cause, Effect, Exit, FileSystem, PlatformError } from "effect";

import { GameIncidentFiles } from "~/game-incident/constant/GameIncidentFiles";
import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";
import { readGameIncidentFx } from "~cli/game-incident/fx/readGameIncidentFx";
import { readGameIncidentTextFx } from "~cli/game-incident/fx/readGameIncidentTextFx";
import { writeLatestGameIncidentFx } from "~/game-incident/fx/writeLatestGameIncidentFx";
import { createCliTestConfig } from "../../serakki-cli/command/fixture";
const startTestConfig = createCliTestConfig();

let root = "";

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "serakki-incident-"));
});

afterEach(async () => {
	await rm(root, {
		force: true,
		recursive: true,
	});
});

const writeIncidentFx = (gameJson: string, marker: number, fileSystem?: FileSystem.FileSystem) =>
	writeLatestGameIncidentFx({
		incidentsRoot: root,
		incident: {
			gameJson,
			saveBytes: Uint8Array.of(marker + 10),
			text: {
				incident: `# Incident ${marker}`,
				failure: `# Failure ${marker}`,
				history: `# History ${marker}`,
				runtimeState: `# Runtime ${marker}`,
			},
		},
	}).pipe(
		fileSystem === undefined
			? Effect.provide(NodeServices.layer)
			: Effect.provideService(FileSystem.FileSystem, fileSystem),
	);

const snapshotFn = (version: string) => ({
	config: startTestConfig,
	version,
	serakki: SerakkiAppVersion,
	contentHash: "a".repeat(64),
});

describe("latest game incident files", () => {
	it("redacts all incident text at persistence without changing captured replay inputs", async () => {
		const privatePath = "C:\\Users\\Synthetic Player\\private\\file.json";
		const gameJson = JSON.stringify(snapshotFn("1.0"));
		const saveBytes = new TextEncoder().encode(privatePath);
		await Effect.runPromise(
			writeLatestGameIncidentFx({
				incidentsRoot: root,
				pathRoots: [
					{
						path: "C:\\Users\\Synthetic Player",
						placeholder: "<data-root>",
					},
				],
				incident: {
					gameJson,
					saveBytes,
					text: {
						incident: privatePath,
						failure: privatePath,
						history: privatePath,
						runtimeState: privatePath,
					},
				},
			}).pipe(Effect.provide(NodeServices.layer)),
		);
		const directory = join(root, GameIncidentFiles.directory);
		for (const name of [
			GameIncidentFiles.incident,
			GameIncidentFiles.failure,
			GameIncidentFiles.history,
			GameIncidentFiles.runtimeState,
		]) {
			expect(await readFile(join(directory, name), "utf8")).toBe(
				"<data-root>\\private\\file.json",
			);
		}
		expect(await readFile(join(directory, GameIncidentFiles.game), "utf8")).toBe(gameJson);
		expect(new Uint8Array(await readFile(join(directory, GameIncidentFiles.save)))).toEqual(
			saveBytes,
		);
	});

	it("admits one complete incident across preparation failure, partial publication and replacement", async () => {
		const fileSystem = await Effect.runPromise(
			FileSystem.FileSystem.pipe(Effect.provide(NodeServices.layer)),
		);
		const directory = join(root, GameIncidentFiles.directory);
		const readFx = readGameIncidentFx(directory).pipe(Effect.provide(NodeServices.layer));
		const textFx = readGameIncidentTextFx({
			input: directory,
			section: "all",
		}).pipe(Effect.provide(NodeServices.layer));
		await Effect.runPromise(writeIncidentFx(JSON.stringify(snapshotFn("1.1")), 1));
		const previous = await Effect.runPromise(readFx);
		const preparationFailure = PlatformError.systemError({
			_tag: "PermissionDenied",
			module: "FileSystem",
			method: "writeFileString",
		});
		let duringPreparation = "";
		const preparation = await Effect.runPromiseExit(
			writeIncidentFx(JSON.stringify(snapshotFn("1.2")), 2, {
				...fileSystem,
				writeFileString: (path, text, options) =>
					basename(path) === GameIncidentFiles.history
						? Effect.gen(function* () {
								duringPreparation = yield* textFx.pipe(Effect.orDie);
								return yield* Effect.fail(preparationFailure);
							})
						: fileSystem.writeFileString(path, text, options),
			}),
		);
		expect(preparation).toMatchObject({
			cause: {
				reasons: [
					{
						_tag: "Fail",
						error: preparationFailure,
					},
				],
			},
		});
		expect(duringPreparation).toBe("# Incident 1\n\n---\n\n# Failure 1\n\n---\n\n# History 1");
		expect(await Effect.runPromise(readFx)).toEqual(previous);
		const publicationFailure = PlatformError.systemError({
			_tag: "PermissionDenied",
			module: "FileSystem",
			method: "rename",
		});
		let rejectedDuringPublication = false;
		const publication = await Effect.runPromiseExit(
			writeIncidentFx(JSON.stringify(snapshotFn("1.3")), 3, {
				...fileSystem,
				rename: (from, to) =>
					basename(to) === GameIncidentFiles.history
						? Effect.gen(function* () {
								rejectedDuringPublication = Exit.isFailure(
									yield* Effect.exit(textFx),
								);
								return yield* Effect.fail(publicationFailure);
							})
						: fileSystem.rename(from, to),
			}),
		);
		expect(publication).toMatchObject({
			cause: {
				reasons: [
					{
						_tag: "Fail",
						error: publicationFailure,
					},
				],
			},
		});
		expect(rejectedDuringPublication).toBe(true);
		expect(await Effect.runPromiseExit(readFx)).toSatisfy(Exit.isFailure);
		expect(await readdir(root)).toEqual([
			GameIncidentFiles.directory,
		]);
		await Effect.runPromise(writeIncidentFx(JSON.stringify(snapshotFn("1.4")), 4));
		expect(await Effect.runPromise(readFx)).toEqual({
			gameJson: JSON.stringify(snapshotFn("1.4")),
			saveBytes: Uint8Array.of(14),
			text: {
				incident: "# Incident 4",
				failure: "# Failure 4",
				history: "# History 4",
				runtimeState: "# Runtime 4",
			},
		});
		let replaced = false;
		const changed = await Effect.runPromiseExit(
			readGameIncidentFx(directory).pipe(
				Effect.provideService(FileSystem.FileSystem, {
					...fileSystem,
					readFileString: (path, encoding) =>
						fileSystem.readFileString(path, encoding).pipe(
							Effect.tap(() => {
								if (basename(path) !== GameIncidentFiles.game || replaced)
									return Effect.void;
								replaced = true;
								return writeIncidentFx(JSON.stringify(snapshotFn("1.5")), 5);
							}),
						),
				}),
			),
		);
		expect(replaced).toBe(true);
		expect(changed).toSatisfy(Exit.isFailure);
		if (Exit.isFailure(changed))
			expect(Cause.pretty(changed.cause)).toContain("incident changed while being read");
		expect(JSON.parse((await Effect.runPromise(readFx)).gameJson).version).toBe("1.5");
		expect(await readdir(root)).toEqual([
			GameIncidentFiles.directory,
		]);
	});

	it("rejects malformed captured input before replacing the previous incident", async () => {
		const previous = JSON.stringify(snapshotFn("1.0"));
		await Effect.runPromise(writeIncidentFx(previous, 1));
		await expect(Effect.runPromise(writeIncidentFx("{}", 2))).rejects.toThrow();
		const directory = join(root, GameIncidentFiles.directory);
		expect(await readFile(join(directory, GameIncidentFiles.game), "utf8")).toBe(previous);
		expect(await readFile(join(directory, GameIncidentFiles.save))).toEqual(
			Buffer.from([
				11,
			]),
		);
	});
});
