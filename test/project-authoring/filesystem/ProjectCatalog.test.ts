import { ProjectCatalogSchema } from "~/project-authoring/schema/ProjectCatalogSchema";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Effect, FileSystem } from "effect";
import { afterEach, describe, expect, it } from "vitest";

import { createProjectCatalogFx } from "~/project-authoring/filesystem/fx/createProjectCatalogFx";

const temporaryDirectories: Array<string> = [];

const realPath = (root: string) =>
	Effect.runPromise(
		FileSystem.FileSystem.pipe(
			Effect.flatMap((fileSystem) => fileSystem.realPath(root)),
			Effect.provide(NodeServices.layer),
		),
	);

const createCatalogPath = async () => {
	const root = await mkdtemp(join(tmpdir(), "serakki-project-catalog-"));
	temporaryDirectories.push(root);
	const catalogPath = join(root, "user-data", "projects.json");
	await mkdir(dirname(catalogPath), {
		recursive: true,
	});
	return catalogPath;
};

afterEach(async () => {
	await Promise.all(
		temporaryDirectories.splice(0).map((root) =>
			rm(root, {
				force: true,
				recursive: true,
			}),
		),
	);
});

describe("filesystem Editor project catalog", () => {
	it("retains concurrent updates from distinct catalog instances", async () => {
		const catalogPath = await createCatalogPath();
		const create = () =>
			Effect.runPromise(
				createProjectCatalogFx({
					catalogPath,
					projectsRoot: join(dirname(catalogPath), "projects"),
				}).pipe(Effect.provide(NodeServices.layer)),
			);
		const [left, right] = await Promise.all([
			create(),
			create(),
		]);
		await Promise.all([
			Effect.runPromise(
				left.addFx({
					root: join(dirname(catalogPath), "left"),
					ownership: "external",
					createdAtMs: 1,
				}),
			),
			Effect.runPromise(
				right.addFx({
					root: join(dirname(catalogPath), "right"),
					ownership: "external",
					createdAtMs: 2,
				}),
			),
		]);

		const stored = ProjectCatalogSchema.parse(JSON.parse(await readFile(catalogPath, "utf8")));
		expect(stored.projects.map(({ root }) => root).sort()).toEqual([
			join(dirname(catalogPath), "left"),
			join(dirname(catalogPath), "right"),
		]);
	});

	it("reconciles managed directories while retaining externals from a valid catalog", async () => {
		const catalogPath = await createCatalogPath();
		const projectsRoot = join(dirname(catalogPath), "projects");
		const managedRoot = join(projectsRoot, "unlisted-managed");
		await mkdir(managedRoot, {
			recursive: true,
		});
		const expected = {
			projects: [
				{
					root: join(dirname(catalogPath), "external-project"),
					ownership: "external",
					createdAtMs: 1,
				},
			],
		};
		await writeFile(catalogPath, JSON.stringify(expected));

		const catalog = await Effect.runPromise(
			createProjectCatalogFx({
				catalogPath,
				projectsRoot,
			}).pipe(Effect.provide(NodeServices.layer)),
		);

		expect(catalog.listFn()).toEqual([
			{
				root: await realPath(managedRoot),
				ownership: "managed",
				createdAtMs: 0,
			},
			...expected.projects,
		]);
		expect(JSON.parse(await readFile(catalogPath, "utf8"))).toEqual({
			projects: catalog.listFn(),
		});
	});

	it("rebuilds an invalid catalog from direct managed directories and forgets externals", async () => {
		const catalogPath = await createCatalogPath();
		const projectsRoot = join(dirname(catalogPath), "projects");
		const managedRoots = [
			join(projectsRoot, "alpha"),
			join(projectsRoot, "broken"),
		];
		await Promise.all(
			managedRoots.map((root) =>
				mkdir(root, {
					recursive: true,
				}),
			),
		);
		await writeFile(join(managedRoots[1]!, "preserved.txt"), "keep");
		await writeFile(
			catalogPath,
			JSON.stringify({
				projects: [
					{
						root: join(dirname(catalogPath), "external"),
						ownership: "external",
						createdAtMs: 1,
					},
				],
				unexpected: true,
			}),
		);

		const catalog = await Effect.runPromise(
			createProjectCatalogFx({
				catalogPath,
				projectsRoot,
			}).pipe(Effect.provide(NodeServices.layer)),
		);

		const canonicalManagedRoots = await Promise.all(managedRoots.map(realPath));
		expect(catalog.listFn()).toEqual(
			canonicalManagedRoots.map((root) => ({
				root,
				ownership: "managed",
				createdAtMs: 0,
			})),
		);
		expect(JSON.parse(await readFile(catalogPath, "utf8"))).toEqual({
			projects: catalog.listFn(),
		});
		expect(await readFile(join(managedRoots[1]!, "preserved.txt"), "utf8")).toBe("keep");
	});
});
