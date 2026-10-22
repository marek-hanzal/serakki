import { Cause, Effect, Exit } from "effect";
import { describe, expect, it } from "vitest";
import { ProjectSchema } from "~/game-config-source/schema/ProjectSchema";
import { createExportHarnessFn } from "./exportStudioProjectFx.test/createExportHarnessFn";

describe("portable Studio source export", () => {
	it("preserves originals, prepared siblings, unused audio and Notes even when the authored game cannot compile", async () => {
		const fixture = createExportHarnessFn();
		fixture.state.awaitIdleFx = Effect.never.pipe(Effect.uninterruptible);
		const result = await Effect.runPromise(fixture.runFx);
		const manifestBytes = fixture.files.get("project.json");
		if (manifestBytes === undefined) throw new Error("Missing committed project");
		const serialized = new TextDecoder().decode(manifestBytes);
		const project = ProjectSchema.parse(JSON.parse(serialized));
		expect(project.revision).toBe(fixture.project.revision);
		expect(project.version).toEqual(fixture.project.version);
		expect(project.config.resources.hero).toBe("missing-hero");
		expect(project.notes["private-note"]).toMatchObject({
			content: "Authoring plans",
			resourceUids: [
				"Hero Portrait",
			],
		});
		const expectedBodies = new Map([
			[
				"image/Hero Portrait.avif",
				"hero-original",
			],
			[
				"image/Hero Portrait.pack.avif",
				"hero-prepared",
			],
			[
				"artwork/item-water.avif",
				"water-original",
			],
			[
				"artwork/item-water.pack.avif",
				"water-prepared",
			],
			[
				"music/unused-music.ogg",
				"music-original",
			],
			[
				"sfx/click.ogg",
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
					download: true,
				},
				...(resource.pack === undefined
					? []
					: [
							{
								projectId: fixture.project.projectId,
								resourceUid: resource.uid,
								version: resource.pack.version,
								body: "pack",
								download: true,
							},
						]),
			]),
		);
		for (const [index, [, options]] of fixture.fetchFn.mock.calls.entries())
			expect(options).toMatchObject({
				credentials: "same-origin",
				cache: "no-store",
				headers: {
					"If-Match": `"${fixture.identities[index]?.version}"`,
				},
			});
		expect(fixture.events.at(-1)).toBe("close project.json");
		expect(fixture.progress.at(-1)).toMatchObject({
			completed: 7,
			total: 7,
			file: "project.json",
		});
		expect(result).toMatchObject({
			files: 7,
			revision: fixture.project.revision,
		});
		expect(serialized).not.toContain("signed-token");
		expect(fixture.awaitIdleFx).not.toHaveBeenCalled();
		expect(fixture.listNotesFx).toHaveBeenCalled();
		expect(fixture.removals).not.toHaveBeenCalled();
		expect(fixture.state.released).toBe(true);
	});

	it.each([
		"short",
		"cancel",
	] as const)("aborts a %s transfer and removes only its newly owned folder", async (failure) => {
		const fixture = createExportHarnessFn();
		if (failure === "short") fixture.bodies.set("hero-original", Uint8Array.of(11));
		else fixture.state.onWriteFn = () => fixture.controller.abort();
		await expect(Effect.runPromise(fixture.runFx)).rejects.toThrow();
		expect(fixture.events).toContain("abort image/Hero Portrait.avif");
		expect(fixture.events).not.toContain("close image/Hero Portrait.avif");
		expect(fixture.files.has("project.json")).toBe(false);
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
		expect(
			fixture.progress.some(({ completed, total }) => total > 0 && completed === total),
		).toBe(false);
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
							currentSpace: 9,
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

	it("cancels the admitted response body when opening its writable file fails", async () => {
		const fixture = createExportHarnessFn();
		fixture.state.onCreateWritableFn = () => {
			throw new Error("Disk unavailable");
		};
		await expect(Effect.runPromise(fixture.runFx)).rejects.toThrow("Disk unavailable");
		expect(fixture.events).toEqual([
			"cancel response",
		]);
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
		expect(fixture.state.released).toBe(true);
	});

	it("interrupts held signed-access acquisition and settles rollback without waiting for its owner", async () => {
		const fixture = createExportHarnessFn();
		const started = Promise.withResolvers<void>();
		fixture.state.signFx = Effect.promise(() => {
			started.resolve();
			return new Promise<void>(() => {});
		});
		const completion = Effect.runPromise(fixture.runFx);
		await started.promise;
		fixture.controller.abort();
		await expect(completion).rejects.toThrow();
		expect(fixture.fetchFn).not.toHaveBeenCalled();
		expect(fixture.files.size).toBe(0);
		expect([
			...fixture.children.values(),
		]).toEqual([
			fixture.previous,
		]);
		expect(fixture.state.released).toBe(true);
	});

	it.each([
		"directory",
		"writable",
	] as const)("retains %s cleanup failure in the cancellation Cause", async (cleanup) => {
		const fixture = createExportHarnessFn();
		const failure = new Error(`${cleanup} cleanup failed`);
		if (cleanup === "directory")
			fixture.state.onRemoveFn = () => {
				throw failure;
			};
		else
			fixture.state.onAbortFn = () => {
				throw failure;
			};
		fixture.state.onWriteFn = () => fixture.controller.abort();
		const exit = await Effect.runPromiseExit(fixture.runFx);
		expect(Exit.isFailure(exit)).toBe(true);
		if (!Exit.isFailure(exit)) throw new Error("Expected failed cancellation");
		expect(Cause.hasInterruptsOnly(exit.cause)).toBe(false);
		if (cleanup === "directory") expect(Cause.pretty(exit.cause)).toContain(failure.message);
		else {
			const aggregate = Cause.squash(exit.cause);
			expect(aggregate).toBeInstanceOf(AggregateError);
			if (!(aggregate instanceof AggregateError))
				throw new Error("Missing failed writable abort");
			expect(aggregate.errors).toContain(failure);
		}
		expect(fixture.state.released).toBe(true);
	});
});
