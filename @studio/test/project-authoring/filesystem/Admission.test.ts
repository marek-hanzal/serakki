import { StudioTestUids as U } from "~test/project-authoring/support/studioTestPayload";
import { access, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Cause, Effect, Exit, FileSystem, PlatformError } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProjectSchema } from "~studio/game-config-source/schema/ProjectSchema";

import {
	createProjectTestHarness,
	type ProjectTestHarness,
} from "./support/createProjectTestHarness";

const iconRead = vi.hoisted<{
	cause?: Cause.Cause<unknown>;
}>(() => ({}));
vi.mock("~/game-config-resource/fx/readVisualIconFx", async (importOriginal) => {
	const original =
		await importOriginal<typeof import("~/game-config-resource/fx/readVisualIconFx")>();
	return {
		readVisualIconFx: (source: string) =>
			iconRead.cause === undefined
				? original.readVisualIconFx(source)
				: Effect.failCause(iconRead.cause),
	};
});

let harness: ProjectTestHarness | undefined;

afterEach(async () => {
	iconRead.cause = undefined;
	await harness?.close();
	harness = undefined;
});

describe("filesystem Studio project admission", () => {
	it("omits an ordinary icon rejection but retains its complete mixed Cause without changing the project", async () => {
		harness = await createProjectTestHarness("serakki-project-icon-");
		const root = await harness.createExternalProject();
		const target = join(root, "project.json");
		const source = ProjectSchema.parse(JSON.parse(await readFile(target, "utf8")));
		source.config.resources.icon = U.waterArtwork;
		await writeFile(target, JSON.stringify(source));
		const repository = await harness.openRepository();
		const opened = await Effect.runPromise(
			repository.openProjectFx({
				root,
			}),
		);
		const before = await readFile(target, "utf8");
		const catalogBefore = await readFile(harness.catalogPath, "utf8");
		const failure = new Error("Icon could not be read.");
		const defect = new Error("Icon read cleanup failed.");
		let cause = Cause.fail(failure);
		iconRead.cause = cause;
		const listFx = repository.listProjectsFx;
		const candidates = await Effect.runPromise(listFx);
		expect(candidates).toEqual([
			expect.objectContaining({
				type: "valid",
				project: expect.objectContaining({
					projectId: opened.projectId,
				}),
			}),
		]);
		expect(candidates[0]).not.toHaveProperty("iconUrl");
		cause = Cause.combine(Cause.combine(cause, Cause.die(defect)), Cause.interrupt(601));
		iconRead.cause = cause;
		const exit = await Effect.runPromiseExit(listFx);
		if (Exit.isSuccess(exit)) throw new Error("Mixed icon failure was hidden.");
		expect(exit.cause.reasons).toHaveLength(1);
		const fatal = exit.cause.reasons[0];
		if (!Cause.isDieReason(fatal) || !Cause.isCause(fatal.defect))
			throw new Error("Mixed icon Cause was reduced to a typed failure.");
		expect(fatal.defect.reasons).toMatchObject(
			cause.reasons.map(({ annotations: _, ...reason }) => reason),
		);
		expect(fatal.defect.reasons.find(Cause.isFailReason)?.error).toBe(failure);
		expect(fatal.defect.reasons.find(Cause.isDieReason)?.defect).toBe(defect);
		expect(await readFile(target, "utf8")).toBe(before);
		expect(await readFile(harness.catalogPath, "utf8")).toBe(catalogBefore);
		expect(await Effect.runPromise(repository.readProjectFx(opened.projectId))).toEqual(opened);
		iconRead.cause = undefined;
		expect(await Effect.runPromise(repository.listProjectsFx)).toEqual([
			expect.objectContaining({
				type: "valid",
				iconUrl: expect.stringMatching(/^data:image\/avif;base64,/),
			}),
		]);
	});

	it("keeps healthy projects available while a malformed catalog rebuild preserves an invalid root", async () => {
		harness = await createProjectTestHarness("serakki-project-admission-");
		const repository = await harness.openRepository();
		const healthy = await harness.createProject(repository, "healthy-project");
		const broken = await harness.createProject(repository, "broken-project");
		const healthyRoot = await Effect.runPromise(
			repository.readProjectRootFx(healthy.projectId),
		);
		const brokenRoot = await Effect.runPromise(repository.readProjectRootFx(broken.projectId));
		if (healthyRoot === null || brokenRoot === null) throw new Error("Managed root missing.");
		await harness.closeRepository(repository);
		const brokenFile = join(brokenRoot, "project.json");
		await writeFile(brokenFile, "{broken");
		const externalRoot = await harness.createExternalProject("forgotten-external");
		await writeFile(
			harness.catalogPath,
			JSON.stringify({
				projects: [
					{
						root: externalRoot,
						ownership: "external",
						createdAtMs: 1,
					},
				],
				unexpected: true,
			}),
		);

		const reopened = await harness.openRepository();
		const candidates = await Effect.runPromise(reopened.listProjectsFx);
		expect(candidates).toHaveLength(2);
		expect(candidates.find((candidate) => candidate.type === "valid")).toMatchObject({
			type: "valid",
			project: {
				projectId: healthy.projectId,
			},
		});
		expect(candidates.find((candidate) => candidate.type === "invalid")).toMatchObject({
			type: "invalid",
			root: brokenRoot,
			validationError: expect.stringContaining(brokenFile),
		});
		await expect(access(brokenRoot)).resolves.toBeUndefined();
	});
	it("keeps mixed reads fatal and admits repaired invalid Notes on the next project-list refresh", async () => {
		harness = await createProjectTestHarness("serakki-project-refresh-");
		const repository = await harness.openRepository();
		const project = await harness.createProject(repository, "repairable-project");
		const root = await Effect.runPromise(repository.readProjectRootFx(project.projectId));
		if (root === null) throw new Error("Managed root missing.");
		await harness.closeRepository(repository);
		const target = join(root, "project.json");
		const source = JSON.parse(await readFile(target, "utf8"));
		await writeFile(
			target,
			JSON.stringify({
				...source,
				notes: {
					[7001]: {},
				},
			}),
		);
		const native = await Effect.runPromise(
			FileSystem.FileSystem.pipe(Effect.provide(NodeServices.layer)),
		);
		let readCause: Cause.Cause<PlatformError.PlatformError> | undefined;
		const reopened = await harness.openRepository({
			...native,
			readFileString: (path, encoding) =>
				String(path) === target && readCause !== undefined
					? Effect.failCause(readCause)
					: native.readFileString(path, encoding),
		});
		expect(await Effect.runPromise(reopened.listProjectsFx)).toEqual([
			expect.objectContaining({
				type: "invalid",
				root,
				validationError: expect.stringContaining(target),
			}),
		]);
		const before = await readFile(target, "utf8");
		const catalogBefore = await readFile(harness.catalogPath, "utf8");
		const failure = PlatformError.systemError({
			_tag: "PermissionDenied",
			module: "FileSystem",
			method: "readFileString",
		});
		const defect = new Error("Project read cleanup failed.");
		readCause = Cause.fail(failure);
		expect(await Effect.runPromise(reopened.listProjectsFx)).toEqual([
			expect.objectContaining({
				type: "invalid",
				root,
			}),
		]);
		readCause = Cause.combine(
			Cause.combine(readCause, Cause.die(defect)),
			Cause.interrupt(621),
		);
		const exit = await Effect.runPromiseExit(reopened.listProjectsFx);
		if (Exit.isSuccess(exit)) throw new Error("Mixed project read became an invalid card.");
		expect(exit.cause.reasons).toHaveLength(1);
		const fatal = exit.cause.reasons[0];
		if (!Cause.isDieReason(fatal) || !Cause.isCause(fatal.defect))
			throw new Error("Mixed materialization Cause was reduced to a typed failure.");
		expect(fatal.defect.reasons).toMatchObject(
			readCause.reasons.map(({ annotations: _, ...reason }) => reason),
		);
		expect(fatal.defect.reasons.find(Cause.isFailReason)?.error).toBe(failure);
		expect(fatal.defect.reasons.find(Cause.isDieReason)?.defect).toBe(defect);
		expect(await readFile(target, "utf8")).toBe(before);
		expect(await readFile(harness.catalogPath, "utf8")).toBe(catalogBefore);
		expect(await Effect.runPromise(native.exists(join(root, "studio.lock")))).toBe(false);
		expect(await Effect.runPromise(reopened.readProjectFx(project.projectId))).toBeNull();
		readCause = undefined;
		await writeFile(target, JSON.stringify(source));
		expect(await Effect.runPromise(reopened.listProjectsFx)).toEqual([
			expect.objectContaining({
				type: "valid",
				project: expect.objectContaining({
					projectId: project.projectId,
				}),
			}),
		]);
		expect(
			(await Effect.runPromise(reopened.readProjectFx(project.projectId)))?.projectId,
		).toBe(project.projectId);
	});

	it("rejects an external project whose embedded Notes fail complete validation", async () => {
		harness = await createProjectTestHarness("serakki-project-external-");
		const root = await harness.createExternalProject("invalid-external");
		const target = join(root, "project.json");
		const source = JSON.parse(await readFile(target, "utf8"));
		await writeFile(
			target,
			JSON.stringify({
				...source,
				notes: {
					[7001]: {},
				},
			}),
		);
		const repository = await harness.openRepository();

		await expect(
			Effect.runPromise(
				repository.openProjectFx({
					root,
				}),
			),
		).rejects.toThrow("could not be opened");
		expect(await Effect.runPromise(repository.listProjectsFx)).toEqual([]);
		expect(JSON.parse(await readFile(harness.catalogPath, "utf8"))).toEqual({
			projects: [],
		});
	});
});
