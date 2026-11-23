import { match } from "ts-pattern";
import { Effect, Exit, Fiber, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import { createFreshProjectFx } from "~studio/project-authoring/fx/createFreshProjectFx";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { StudioProjectHost } from "~studio/project-authoring/service/StudioProjectHost";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { ProjectCatalogAtom } from "~studio/project-authoring/atom/ProjectCatalogAtom";
import { RendererCommandRuntime } from "~/renderer/atom/RendererCommandRuntime";
import { readExactCauseFailureFn } from "~/effect-cause/fn/readExactCauseFailureFn";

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

const requireHostFx = (operation: ProjectRepositoryError["operation"], message: string) =>
	Effect.serviceOption(StudioProjectHost).pipe(
		Effect.flatMap(
			Option.match({
				onNone: () =>
					Effect.fail(
						new ProjectRepositoryError({
							operation,
							message,
						}),
					),
				onSome: Effect.succeed,
			}),
		),
	);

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
				({ projectId }) => repository.deleteProjectFx(projectId).pipe(Effect.as(true)),
			)
			.with(
				{
					action: "dismiss-invalid-project",
				},
				({ root }) =>
					requireHostFx(
						"dismiss-invalid-project",
						"Removing blocked projects is unavailable in this Studio.",
					).pipe(
						Effect.flatMap((host) => host.dismissInvalidProjectFx(root)),
						Effect.as(true),
					),
			)
			.with(
				{
					action: "import-json",
				},
				() =>
					requireHostFx(
						"import-json-directory",
						"Importing project source is unavailable in this Studio.",
					).pipe(
						Effect.flatMap((host) => host.importJsonDirectoryFx),
						Effect.map((project) => project !== null),
					),
			)
			.with(
				{
					action: "open-project-folder",
				},
				({ root }) =>
					requireHostFx(
						"open-project-directory",
						"Opening project folders is unavailable in this Studio.",
					).pipe(
						Effect.flatMap((host) => host.openProjectDirectoryFx(root)),
						Effect.as(false),
					),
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

/**
 * Owns mutation → canonical reread → settlement, independently of the initiating route. Its writer
 * is the catalog's only command admission: nothing starts while a command or catalog read runs or
 * after a fatal failure.
 */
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
