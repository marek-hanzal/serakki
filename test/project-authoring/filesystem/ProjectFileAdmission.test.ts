import { parseVersionFn } from "~/game-version/fn/parseVersionFn";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import { createProjectFilesHarness } from "./ProjectFiles.test/harness";

const openHarnesses: Array<Awaited<ReturnType<typeof createProjectFilesHarness>>> = [];
afterEach(async () => {
	await Promise.all(openHarnesses.splice(0).map((harness) => harness.close()));
});

describe("Editor project file admission", () => {
	it("rejects orphaned audio metadata instead of silently dropping it on reopen", async () => {
		const harness = await createProjectFilesHarness();
		openHarnesses.push(harness);
		await harness.write({
			serapack: parseVersionFn(editorTestPayload.version),
			marker: {
				serakki: SerakkiAppVersion,
				revision: 1,
			},
			config: editorTestPayload.config,
			resources: editorTestPayload.resources,
		});
		await mkdir(join(harness.root, "music"));
		await writeFile(
			join(harness.root, "music", "orphan.json"),
			JSON.stringify({
				title: "Dusty Plains",
			}),
		);
		await expect(harness.read()).rejects.toThrow("has no paired resource");
	});

	it("rejects a stale root game schema", async () => {
		const harness = await createProjectFilesHarness();
		openHarnesses.push(harness);
		await harness.write({
			serapack: parseVersionFn(editorTestPayload.version),
			marker: {
				serakki: SerakkiAppVersion,
				revision: 1,
			},
			config: editorTestPayload.config,
			resources: editorTestPayload.resources,
		});
		await writeFile(join(harness.root, "schema.json"), "{}\n");

		await expect(harness.read()).rejects.toThrow("does not match the current project schema");
	});

	it("admits only same-major Editor writer provenance without changing project bytes", async () => {
		const harness = await createProjectFilesHarness();
		openHarnesses.push(harness);
		await harness.write({
			serapack: parseVersionFn(editorTestPayload.version),
			marker: {
				serakki: SerakkiAppVersion,
				revision: 1,
			},
			config: editorTestPayload.config,
			resources: editorTestPayload.resources,
		});
		const markerPath = join(harness.root, "project.json");
		const major = SerakkiAppVersion.slice(0, SerakkiAppVersion.indexOf("."));
		await writeFile(
			markerPath,
			`${JSON.stringify({
				serakki: `${major}.999.999`,
				revision: 1,
			})}\n`,
		);
		await expect(harness.read()).resolves.toMatchObject({
			marker: {
				serakki: `${major}.999.999`,
				revision: 1,
			},
		});

		const incompatible = `${JSON.stringify({
			serakki: `${Number(major) + 1}.0.0`,
			revision: 1,
		})}\n`;
		await writeFile(markerPath, incompatible);
		await expect(harness.read()).rejects.toMatchObject({
			_tag: "SerakkiVersionIncompatibleError",
			artifact: "Editor project",
		});
		await expect(readFile(markerPath, "utf8")).resolves.toBe(incompatible);
	});
});
