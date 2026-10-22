import { Cause, Deferred, Exit, FileSystem, Option, Path, Result } from "effect";
import { Effect } from "effect";
import { ProjectCatalogEntrySchema } from "~/project-authoring/schema/ProjectCatalogEntrySchema";
import { ProjectCatalogSchema } from "~/project-authoring/schema/ProjectCatalogSchema";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { createFilesystemWriteFx } from "~/filesystem-write/fx/createFilesystemWriteFx";
import type { ProjectCatalog } from "~/project-authoring/type/ProjectCatalog";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";

const encoder = new TextEncoder();

const createErrorFn = (message: string, cause?: unknown) =>
	new ProjectRepositoryError({
		operation: "list-projects",
		message,
		cause,
	});

const parseStoredCatalogFn = (source: string) => {
	try {
		return ProjectCatalogSchema.parse(JSON.parse(source));
	} catch {
		return null;
	}
};

/** Opens the one main-owned path registry; project contents always remain authoritative. */
export const createProjectCatalogFx = Effect.fn("createProjectCatalogFx")(function* ({
	catalogPath,
	projectsRoot,
}: {
	readonly catalogPath: string;
	readonly projectsRoot: string;
}) {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const filesystemWrite = yield* createFilesystemWriteFx();
	const lock = `${catalogPath}.lock`;
	const temporary = `${catalogPath}.pending`;
	const writeJsonFx = (value: unknown) =>
		Effect.gen(function* () {
			yield* filesystemWrite.replaceFileFx({
				lock,
				target: temporary,
				bytes: encoder.encode(`${JSON.stringify(value, undefined, "\t")}\n`),
			});
			yield* fileSystem.rename(temporary, catalogPath);
		}).pipe(
			Effect.onExitIf(Exit.isFailure, () =>
				fileSystem.remove(temporary, {
					force: true,
				}),
			),
		);
	yield* fileSystem.makeDirectory(path.dirname(catalogPath), {
		recursive: true,
	});
	yield* fileSystem.makeDirectory(projectsRoot, {
		recursive: true,
	});
	const managedProjectsRoot = yield* fileSystem.realPath(projectsRoot);
	const readReconciledFx = Effect.gen(function* () {
		const stored = yield* Effect.gen(function* () {
			if (!(yield* fileSystem.exists(catalogPath))) return null;
			const source = yield* fileSystem.readFileString(catalogPath);
			return parseStoredCatalogFn(source);
		});
		const previousManaged = new Map(
			(stored?.projects ?? [])
				.filter((entry) => entry.ownership === "managed")
				.map(
					(entry) =>
						[
							entry.root,
							entry,
						] as const,
				),
		);
		const managed: Array<ProjectCatalogEntrySchema.Type> = [];
		for (const name of (yield* fileSystem.readDirectory(managedProjectsRoot)).sort()) {
			if (name === ".projects.lock") continue;
			const root = path.join(managedProjectsRoot, name);
			if ((yield* fileSystem.stat(root)).type !== "Directory") continue;
			managed.push(
				ProjectCatalogEntrySchema.parse({
					root,
					ownership: "managed",
					createdAtMs: previousManaged.get(root)?.createdAtMs ?? 0,
					dismissed: previousManaged.get(root)?.dismissed,
				}),
			);
		}
		const managedRoots = new Set(managed.map((entry) => entry.root));
		return ProjectCatalogSchema.parse({
			projects: [
				...managed,
				...(stored?.projects ?? []).filter(
					(entry) => entry.ownership === "external" && !managedRoots.has(entry.root),
				),
			],
		});
	});
	let catalog: ProjectCatalogSchema.Type;
	const updateFx = (
		updateFn: (
			current: ReadonlyArray<ProjectCatalogEntrySchema.Type>,
		) => ReadonlyArray<ProjectCatalogEntrySchema.Type>,
	) =>
		Effect.gen(function* () {
			const settlement = yield* Deferred.make<void, unknown>();
			return yield* filesystemWrite
				.withLockFx(
					lock,
					Effect.gen(function* () {
						const current = yield* readReconciledFx;
						const next = ProjectCatalogSchema.parse({
							projects: updateFn(current.projects),
						});
						yield* Effect.gen(function* () {
							yield* writeJsonFx(next);
							catalog = next;
						}).pipe(
							Effect.onExit((exit) => Deferred.done(settlement, exit)),
							Effect.uninterruptible,
						);
					}),
				)
				.pipe(
					// The joined lock race may report only interruption; retain the accepted publication's exact Cause.
					Effect.onErrorIf(Cause.hasInterruptsOnly, () =>
						Deferred.poll(settlement).pipe(
							Effect.flatMap(Option.getOrElse(() => Effect.void)),
							Effect.catchCause((cause) => Effect.die(cause)),
						),
					),
				);
		}).pipe(
			Effect.catchCause((cause) => {
				const failure = readExactCauseFailureFn(cause);
				if (Option.isSome(failure))
					return Effect.fail(
						createErrorFn(
							"The Studio project catalog could not be saved.",
							failure.value,
						),
					);
				const error = Cause.findError(cause);
				// Catalog callers may ignore ordinary failures; mixed causes must remain fatal.
				return Result.isFailure(error)
					? Effect.failCause(error.failure)
					: Effect.die(cause);
			}),
		);
	// No catalog capability escapes before its first reconciled snapshot is published.
	yield* updateFx((projects) => projects);

	return {
		addFx: (entry) =>
			updateFx((projects) => [
				...projects.filter((candidate) => candidate.root !== entry.root),
				entry,
			]),
		// Keep dismissal in the catalog so managed-directory discovery cannot resurrect it.
		dismissFx: (root) =>
			updateFx((projects) =>
				projects.map((entry) =>
					entry.root === root
						? {
								...entry,
								dismissed: true,
							}
						: entry,
				),
			),
		listFn: () => catalog.projects,
		removeFx: (root) => updateFx((projects) => projects.filter((entry) => entry.root !== root)),
	} satisfies ProjectCatalog;
});
