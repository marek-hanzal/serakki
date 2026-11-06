import * as NodeServices from "@effect/platform-node/NodeServices";
import { access, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Cause, Console, Deferred, Effect, Exit, FileSystem, Logger, PlatformError } from "effect";
import { CliError, Command } from "effect/cli";
import { TestClock } from "effect/testing";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { StudioImportCommand } from "~/serakki-cli/command/StudioImportCommand";
import { ProjectSchema } from "~/game-config-source/schema/ProjectSchema";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { createTestPngBytes } from "~test/game-directory-support/fn/createTestPngBytes";
import {
	createProjectTestHarness,
	type ProjectTestHarness,
} from "~test/project-authoring/filesystem/support/createProjectTestHarness";

const paths = vi.hoisted(() => ({
	root: "",
	catalog: "",
	projects: "",
	runtime: "",
}));
vi.mock("~/application-data/fx/resolveSerakkiUserDataPathsFx", () => ({
	resolveSerakkiUserDataPathsFx: () =>
		Effect.sync(() => ({
			studio: paths,
		})),
}));

let harness: ProjectTestHarness;
beforeEach(async () => {
	harness = await createProjectTestHarness("serakki-standalone-import-");
	paths.root = dirname(harness.catalogPath);
	paths.runtime = join(paths.root, "runtime.json");
	paths.catalog = harness.catalogPath;
	paths.projects = harness.projectsRoot;
});
afterEach(async () => harness.close());

it("acknowledges standalone import only after its snapshot is published to disk", async () => {
	const repository = await harness.openRepository();
	const project = await harness.createProject(repository);
	const root = await Effect.runPromise(repository.readProjectRootFx(project.projectId));
	if (root === null) throw new Error("Missing project root.");
	await harness.closeRepository(repository);
	const source = join(harness.temporaryDirectory, "offline-gem.png");
	await writeFile(source, createTestPngBytes());
	const native = await Effect.runPromise(
		FileSystem.FileSystem.pipe(Effect.provide(NodeServices.layer)),
	);
	const entered = Effect.runSync(Deferred.make<void>());
	const release = Effect.runSync(Deferred.make<void>());
	const output = vi.fn();
	const running = Effect.runPromiseExit(
		Command.runWith(StudioImportCommand, {
			version: "1.0",
		})([
			"artwork",
			"--project-id",
			project.projectId,
			"--file",
			source,
		]).pipe(
			Effect.provideService(FileSystem.FileSystem, {
				...native,
				rename: (from, to) =>
					Effect.gen(function* () {
						if (to === join(root, "project.json")) {
							yield* Deferred.succeed(entered, undefined);
							yield* Deferred.await(release);
						}
						yield* native.rename(from, to);
					}),
			}),
			Effect.provideService(Console.Console, {
				...console,
				log: output,
			}),
			Effect.provide(Logger.layer([])),
			Effect.provide(TestClock.layer()),
			Effect.provide(NodeServices.layer),
		),
	);
	try {
		await Effect.runPromise(Deferred.await(entered));
		expect(output).not.toHaveBeenCalled();
	} finally {
		Effect.runSync(Deferred.succeed(release, undefined));
		await running;
	}
	expect(Exit.isSuccess(await running)).toBe(true);
	const reopened = await harness.openRepository();
	const fresh = await Effect.runPromise(reopened.readProjectFx(project.projectId));
	expect(fresh?.revision).toBeGreaterThan(project.revision);
	const imported = fresh?.resources.filter(({ title }) => title === "Offline Gem");
	expect(imported).toHaveLength(1);
	expect(output.mock.calls).toEqual([
		[
			`Offline Gem\t${imported?.[0]?.uid}`,
		],
	]);
});

it("rejects failed standalone snapshot publication without a success ACK and retains its cause through cleanup", async () => {
	const repository = await harness.openRepository();
	const project = await harness.createProject(repository);
	const root = await Effect.runPromise(repository.readProjectRootFx(project.projectId));
	if (root === null) throw new Error("Missing project root.");
	await harness.closeRepository(repository);
	const target = join(root, "project.json");
	const before = await readFile(target);
	const source = join(harness.temporaryDirectory, "offline-gem.png");
	await writeFile(source, createTestPngBytes());
	const native = await Effect.runPromise(
		FileSystem.FileSystem.pipe(Effect.provide(NodeServices.layer)),
	);
	const denied = PlatformError.systemError({
		_tag: "PermissionDenied",
		module: "FileSystem",
		method: "rename",
		pathOrDescriptor: target,
		description: "Injected snapshot publication failure",
	});
	const cleanupDenied = PlatformError.systemError({
		_tag: "PermissionDenied",
		module: "FileSystem",
		method: "rename",
		pathOrDescriptor: target,
		description: "Injected cleanup publication failure",
	});
	const staging: string[] = [];
	const pending: ProjectSchema.Type[] = [];
	const output = vi.fn();
	const result = await Effect.runPromiseExit(
		Command.runWith(StudioImportCommand, {
			version: "1.0",
		})([
			"artwork",
			"--project-id",
			project.projectId,
			"--file",
			source,
		]).pipe(
			Effect.provideService(FileSystem.FileSystem, {
				...native,
				makeTempDirectory: (options) =>
					native.makeTempDirectory(options).pipe(
						Effect.tap((directory) =>
							Effect.sync(() => {
								if (options?.directory === undefined) staging.push(directory);
							}),
						),
					),
				rename: (from, to) =>
					Effect.gen(function* () {
						if (to !== target) return yield* native.rename(from, to);
						pending.push(
							ProjectSchema.parse(JSON.parse(yield* native.readFileString(from))),
						);
						return yield* Effect.fail(pending.length === 1 ? denied : cleanupDenied);
					}),
			}),
			Effect.provideService(Console.Console, {
				...console,
				log: output,
			}),
			Effect.provide(Logger.layer([])),
			Effect.provide(TestClock.layer()),
			Effect.provide(NodeServices.layer),
		),
	);
	expect(pending).toHaveLength(2);
	const imported = pending[0]?.resources.find(({ title }) => title === "Offline Gem");
	expect(imported).toBeDefined();
	await expect(access(join(root, "artwork", `${imported?.uid}.avif`))).resolves.toBeUndefined();
	expect(await readFile(target)).toEqual(before);
	for (const file of [
		join(root, "project.json.pending"),
		join(root, "studio.lock"),
		...staging,
	])
		await expect(access(file)).rejects.toMatchObject({
			code: "ENOENT",
		});
	expect(staging).toHaveLength(1);
	expect({
		exit: result._tag,
		output: output.mock.calls,
	}).toEqual({
		exit: "Failure",
		output: [],
	});
	if (Exit.isSuccess(result)) throw new Error("Expected CLI persistence failure.");
	const error = Cause.squash(result.cause);
	expect(error).toBeInstanceOf(CliError.UserError);
	if (!(error instanceof CliError.UserError)) throw new Error("Expected CLI user error.");
	expect(error.cause).toBeInstanceOf(ProjectRepositoryError);
	if (!(error.cause instanceof ProjectRepositoryError))
		throw new Error("Expected repository error.");
	expect(error.cause.operation).toBe("await-idle");
	expect(Cause.isCause(error.cause.cause)).toBe(true);
	if (!Cause.isCause(error.cause.cause)) throw new Error("Expected original persistence cause.");
	expect(Cause.squash(error.cause.cause)).toBe(denied);
});
