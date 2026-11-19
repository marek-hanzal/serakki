import { ProjectCatalogSchema } from "~studio/project-authoring/schema/ProjectCatalogSchema";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { Effect, FileSystem, PlatformError } from "effect";
import { afterEach, describe, expect, it } from "vitest";

import { createProjectCatalogFx } from "~studio/project-authoring/fx/createProjectCatalogFx";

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

describe("filesystem Studio project catalog", () => {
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
		const native = await Effect.runPromise(
			FileSystem.FileSystem.pipe(Effect.provide(NodeServices.layer)),
		);
		let rejectWrite = false;
		const writeError = PlatformError.systemError({
			_tag: "Unknown",
			module: "FileSystem",
			method: "writeFile",
			description: "Injected partial catalog write failure",
		});
		const openFx = createProjectCatalogFx({
			catalogPath,
			projectsRoot,
		}).pipe(
			Effect.provideService(FileSystem.FileSystem, {
				...native,
				writeFile: (target, bytes, options) =>
					Effect.gen(function* () {
						if (
							rejectWrite &&
							(basename(target) === "projects.json" ||
								basename(target) === "projects.json.pending")
						) {
							rejectWrite = false;
							yield* native.writeFile(
								target,
								bytes.subarray(0, bytes.length / 2),
								options,
							);
							return yield* Effect.fail(writeError);
						}
						yield* native.writeFile(target, bytes, options);
					}),
			}),
			Effect.provide(NodeServices.layer),
		);
		const catalog = await Effect.runPromise(openFx);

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
		const previous = await readFile(catalogPath);
		const entries = catalog.listFn();
		const externalRoot = expected.projects[0]!.root;
		rejectWrite = true;
		await expect(Effect.runPromise(catalog.dismissFx(externalRoot))).rejects.toMatchObject({
			operation: "list-projects",
			cause: {
				operation: "replace-file",
				cause: writeError,
			},
		});
		expect(await readFile(catalogPath)).toEqual(previous);
		expect(catalog.listFn()).toEqual(entries);
		const reopened = await Effect.runPromise(openFx);
		expect(reopened.listFn()).toEqual(entries);
		await Effect.runPromise(reopened.dismissFx(externalRoot));
		const retried = await Effect.runPromise(openFx);
		expect(retried.listFn()).toEqual(
			entries.map((entry) =>
				entry.root === externalRoot
					? {
							...entry,
							dismissed: true,
						}
					: entry,
			),
		);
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
