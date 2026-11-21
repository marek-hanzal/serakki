import { Effect, type ManagedRuntime } from "effect";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { StudioUnsavedChanges } from "~studio/authoring-session/service/StudioUnsavedChanges";

/** Accepted writes settle before a final dirty check; a late Save requires another idle pass. */
export const bootstrapRendererControlledCloseFx = Effect.fn("bootstrapRendererControlledCloseFx")(
	({
		lifecycle,
		rendererRuntime,
	}: {
		readonly lifecycle: Pick<Window["serakkiStudio"]["lifecycle"], "onBeforeCloseFn">;
		readonly rendererRuntime: Pick<
			ManagedRuntime.ManagedRuntime<ProjectRepository | StudioUnsavedChanges, never>,
			"runPromise"
		>;
	}) =>
		Effect.acquireRelease(
			Effect.sync(() =>
				lifecycle.onBeforeCloseFn(async () => {
					while (true) {
						const canLeave = await rendererRuntime.runPromise(
							Effect.flatMap(StudioUnsavedChanges, (owner) =>
								Effect.promise(() => owner.requestLeaveFn()),
							),
						);
						if (!canLeave)
							throw new Error(
								"Native close was canceled because Studio has unsaved changes.",
							);
						await rendererRuntime.runPromise(
							Effect.flatMap(
								ProjectRepository,
								(repository) => repository.awaitIdleFx,
							),
						);
						const hasDrafts = await rendererRuntime.runPromise(
							Effect.map(StudioUnsavedChanges, (owner) => {
								owner.refreshFn();
								return owner.getSnapshotFn().hasDirtySession;
							}),
						);
						if (!hasDrafts) return;
					}
				}),
			),
			(removeFn) => Effect.sync(removeFn),
		),
);
