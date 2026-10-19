import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect } from "effect";

import { GameIncidentFiles } from "~shared/GameIncidentMetadata";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { writeLatestGameIncidentFx } from "~/game-incident/fx/writeLatestGameIncidentFx";
import { startTestConfig } from "~test/game-start/support/startTestConfig";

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

const writeIncidentFx = (gameJson: string, marker: number) =>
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
	}).pipe(Effect.provide(NodeServices.layer));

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

	it("hard-overwrites captured session configuration, save and reports without a source directory", async () => {
		for (const marker of [
			1,
			2,
		]) {
			await Effect.runPromise(
				writeIncidentFx(JSON.stringify(snapshotFn(`1.${marker}`)), marker),
			);
		}
		const directory = join(root, GameIncidentFiles.directory);
		expect(JSON.parse(await readFile(join(directory, GameIncidentFiles.game), "utf8"))).toEqual(
			snapshotFn("1.2"),
		);
		expect(await readFile(join(directory, GameIncidentFiles.save))).toEqual(
			Buffer.from([
				12,
			]),
		);
		expect(await readFile(join(directory, GameIncidentFiles.incident), "utf8")).toBe(
			"# Incident 2",
		);
		expect(await readFile(join(directory, GameIncidentFiles.failure), "utf8")).toBe(
			"# Failure 2",
		);
		expect(await readFile(join(directory, GameIncidentFiles.history), "utf8")).toBe(
			"# History 2",
		);
		expect(await readFile(join(directory, GameIncidentFiles.runtimeState), "utf8")).toBe(
			"# Runtime 2",
		);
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
