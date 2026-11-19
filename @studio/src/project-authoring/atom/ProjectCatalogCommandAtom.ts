import { match } from "ts-pattern";
import { Effect, Exit, Fiber, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import { createFreshProjectFx } from "~studio/project-authoring/fx/createFreshProjectFx";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { StudioProjectTransfer } from "~studio/project-authoring/service/StudioProjectTransfer";
import { StudioProjectDirectoryHost } from "~studio/project-authoring/service/StudioProjectDirectoryHost";
import { StudioProjectDirectories } from "~studio/project-authoring/service/StudioProjectDirectories";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { ProjectCatalogAtom } from "~studio/project-authoring/atom/ProjectCatalogAtom";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";

export namespace ProjectCatalogCommandAtom {
	export type Command = (
		| {
				readonly action: "create" | "delete-project";
				readonly projectId: string;
		  }
		| {
				readonly action: "import-json";
		  }
		| {
				readonly action: "open-project-folder" | "dismiss-invalid-project";
				readonly root: string;
		  }
	) & {
		readonly identity?: object;
	};

	export type Input =
		| Command
		| {
				readonly action: "refresh";
		  };

	export interface Request {
		readonly command: Command;
		readonly identity: object;
	}
	export interface State {
		readonly request: Request | undefined;
		readonly result: AsyncResult.AsyncResult<object | undefined, Error>;
	}
}

const RequestAtom = Atom.make<ProjectCatalogCommandAtom.Request | undefined>(undefined).pipe(
	Atom.keepAlive,
);

const RunnerAtom = RendererCommandRuntime.atom((get) => {
	const request = get(RequestAtom);
	if (request === undefined) return Effect.succeed(undefined);
	return Effect.gen(function* () {
		const repository = yield* ProjectRepository;
		const reload = yield* match(request.command)
			.with(
				{
					action: "create",
				},
				({ projectId }) => createFreshProjectFx(projectId).pipe(Effect.as(true)),
			)
			.with(
				{
					action: "delete-project",
				},
				({ projectId }) =>
					Effect.gen(function* () {
						yield* repository.deleteProjectFx(projectId);
						yield* Atom.set(ProjectCatalogAtom, {
							action: "delete-project",
							projectId,
						});
						return true;
					}),
			)
			.with(
				{
					action: "dismiss-invalid-project",
				},
				({ root }) =>
					Effect.gen(function* () {
						const directories = Option.getOrUndefined(
							yield* Effect.serviceOption(StudioProjectDirectories),
						);
						yield* directories?.dismissInvalidProjectFx?.(root) ??
							Effect.fail(
								new ProjectRepositoryError({
									operation: "dismiss-invalid-project",
									message:
										"Removing blocked projects is unavailable in this Studio.",
								}),
							);
						yield* Atom.set(ProjectCatalogAtom, {
							action: "dismiss-invalid-project",
							root,
						});
						return true;
					}),
			)
			.with(
				{
					action: "import-json",
				},
				() =>
					Effect.gen(function* () {
						const transfer = Option.getOrUndefined(
							yield* Effect.serviceOption(StudioProjectTransfer),
						);
						const project = yield* transfer?.importJsonDirectoryFx ??
							Effect.fail(
								new ProjectRepositoryError({
									operation: "import-json-directory",
									message:
										"Importing project source is unavailable in this Studio.",
								}),
							);
						return project !== null;
					}),
			)
			.with(
				{
					action: "open-project-folder",
				},
				({ root }) =>
					Effect.gen(function* () {
						const host = yield* StudioProjectDirectoryHost;
						yield* host.openProjectDirectoryFx?.(root) ??
							Effect.fail(
								new ProjectRepositoryError({
									operation: "open-project-directory",
									message:
										"Opening project folders is unavailable in this Studio.",
								}),
							);
						return false;
					}),
			)
			.exhaustive();
		if (reload) {
			yield* Atom.set(ProjectCatalogAtom, {
				action: "refresh",
			});
			const refreshed = yield* Effect.exit(
				Atom.getResult(ProjectCatalogAtom, {
					suspendOnWaiting: true,
				}),
			);
			// The write is accepted. A typed read failure belongs to the read result; retry rereads only.
			if (
				Exit.isFailure(refreshed) &&
				Option.isNone(readExactCauseFailureFn(refreshed.cause))
			)
				return yield* Effect.failCause(refreshed.cause);
		}
		return request.identity;
	}).pipe(
		Effect.onExit(() => Effect.yieldNow),
		// The child owns its yield; a synchronous registry read cannot flush admission away.
		Effect.forkChild({
			startImmediately: true,
		}),
		Effect.flatMap(Fiber.join),
	);
}).pipe(Atom.keepAlive);

/** Owns mutation → canonical reread → settlement, independently of the initiating route. */
export const ProjectCatalogCommandAtom = Atom.writable(
	(get): ProjectCatalogCommandAtom.State => ({
		request: get(RequestAtom),
		result: get(RunnerAtom),
	}),
	(context, command: ProjectCatalogCommandAtom.Input) => {
		const result = context.get(RunnerAtom);
		if (result.waiting) return;
		if (AsyncResult.isFailure(result) && Option.isNone(readExactCauseFailureFn(result.cause)))
			return;
		const catalog = context.get(ProjectCatalogAtom);
		if (catalog.waiting) return;
		if (AsyncResult.isFailure(catalog) && Option.isNone(readExactCauseFailureFn(catalog.cause)))
			return;
		if (command.action === "refresh") {
			context.set(ProjectCatalogAtom, command);
			return;
		}
		context.set(RequestAtom, {
			command,
			identity: command.identity ?? {},
		});
	},
).pipe(Atom.keepAlive);
