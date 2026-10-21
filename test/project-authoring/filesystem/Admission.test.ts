import { access, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import { afterEach, describe, expect, it } from "vitest";

import {
	createProjectTestHarness,
	type ProjectTestHarness,
} from "./support/createProjectTestHarness";

let harness: ProjectTestHarness | undefined;

afterEach(async () => {
	await harness?.close();
	harness = undefined;
});

describe("filesystem Studio project admission", () => {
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
	it("admits a repaired invalid embedded Note on the next project-list refresh", async () => {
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
					broken: {},
				},
			}),
		);
		const reopened = await harness.openRepository();
		expect(await Effect.runPromise(reopened.listProjectsFx)).toEqual([
			expect.objectContaining({
				type: "invalid",
				root,
				validationError: expect.stringContaining(target),
			}),
		]);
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
					broken: {},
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
