import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { ProjectSchema } from "~studio/game-config-source/schema/ProjectSchema";
import { normalizeGameConfigFn } from "~/game-config/fn/normalizeGameConfigFn";
import { StudioTestUids as U } from "~test/project-authoring/support/studioTestPayload";
import {
	createExportHarnessFn,
	ExportTestUids as E,
} from "./exportStudioProjectFx.test/createExportHarnessFn";

describe("portable Studio source export", () => {
	it("preserves originals, prepared siblings, unused audio and Notes even when the authored game cannot compile", async () => {
		const fixture = createExportHarnessFn();
		fixture.state.awaitIdleFx = Effect.never.pipe(Effect.uninterruptible);
		await Effect.runPromise(fixture.runFx);
		const manifestBytes = fixture.files.get("project.json");
		if (manifestBytes === undefined) throw new Error("Missing committed project");
		const serialized = new TextDecoder().decode(manifestBytes);
		const project = ProjectSchema.parse(JSON.parse(serialized));
		expect(serialized).toBe(
			JSON.stringify({
				...project,
				config: normalizeGameConfigFn(project.config),
			}),
		);
		expect(project.revision).toBe(fixture.project.revision);
		expect(project.version).toEqual(fixture.project.version);
		expect(project.config.resources.hero).toBe(E.missingHero);
		expect(project.notes[E.note]).toMatchObject({
			content: "Authoring plans",
			resourceUids: [
				E.hero,
			],
		});
		const expectedBodies = new Map([
			[
				`image/${E.hero}.avif`,
				"hero-original",
			],
			[
				`image/${E.hero}.pack.avif`,
				"hero-prepared",
			],
			[
				`artwork/${U.waterArtwork}.avif`,
				"water-original",
			],
			[
				`artwork/${U.waterArtwork}.pack.avif`,
				"water-prepared",
			],
			[
				`music/${E.music}.ogg`,
				"music-original",
			],
			[
				`sfx/${E.sfx}.ogg`,
				"sfx-original",
			],
		]);
		expect(
			[
				...fixture.files.keys(),
			].sort(),
		).toEqual(
			[
				...expectedBodies.keys(),
				"project.json",
			].sort(),
		);
		for (const [file, version] of expectedBodies)
			expect(fixture.files.get(file)).toEqual(fixture.bodies.get(version));
		expect(fixture.identities).toEqual(
			fixture.project.resources.flatMap((resource) => [
				{
					projectId: fixture.project.projectId,
					resourceUid: resource.uid,
					version: resource.version,
				},
				...(resource.pack === undefined
					? []
					: [
							{
								projectId: fixture.project.projectId,
								resourceUid: resource.uid,
								version: resource.pack.version,
								body: "pack",
							},
						]),
			]),
		);
		expect(fixture.events.at(-1)).toBe("close project.json");
		expect(fixture.progress.at(-1)).toMatchObject({
			completed: 7,
			total: 7,
			file: "project.json",
		});
		expect(serialized).not.toContain("signed-token");
		expect(fixture.awaitIdleFx).not.toHaveBeenCalled();
		expect(fixture.listNotesFx).toHaveBeenCalled();
		expect(fixture.removals).not.toHaveBeenCalled();
		expect(fixture.state.released).toBe(true);
	});

	it.each([
		"version",
		"config",
		"notes",
	] as const)("rejects a same-revision %s change during manifest settlement", async (change) => {
		const fixture = createExportHarnessFn();
		fixture.state.onCloseFn = (file) => {
			if (file !== "project.json") return;
			if (change === "version")
				fixture.state.current = {
					...fixture.project,
					version: {
						major: 5,
						minor: 0,
					},
				};
			else if (change === "config")
				fixture.state.current = {
					...fixture.project,
					config: {
						...fixture.project.config,
						start: {
							...fixture.project.config.start,
							currentSpaceUid: E.changedSpace,
						},
					},
				};
			else
				fixture.state.notes = fixture.state.notes.map((note) => ({
					...note,
					content: "Later plans",
					updatedAtMs: 2,
				}));
		};
		await expect(Effect.runPromise(fixture.runFx)).rejects.toThrow(/changed/i);
		expect(fixture.events.at(-1)).toBe("close project.json");
		expect(fixture.removals).toHaveBeenCalledExactlyOnceWith(
			expect.stringContaining("studio-test-export-"),
			{
				recursive: true,
			},
		);
		expect([
			...fixture.children.values(),
		]).toEqual([
			fixture.previous,
		]);
		expect(fixture.progress.at(-1)?.completed).toBeLessThan(7);
		expect(fixture.state.released).toBe(true);
	});
});
