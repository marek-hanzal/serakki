import { Effect, Fiber, Scope } from "effect";
import { createContext, useContext, useEffect, useState, type PropsWithChildren } from "react";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import type { Project } from "~/project-authoring/type/Project";
import {
	createEditorGraphWorkerFx,
	type EditorGraphWorker,
	type EditorGraphSnapshot,
} from "~/graph/worker/createEditorGraphWorkerFx";

type GraphSession =
	| {
			readonly status: "loading";
	  }
	| {
			readonly status: "error";
			readonly message: string;
	  }
	| {
			readonly status: "ready";
			readonly worker: EditorGraphSnapshot;
	  };
const LoadingSession: GraphSession = {
	status: "loading",
};
const EditorGraphContext = createContext<GraphSession>(LoadingSession);

/** One route-owned worker under the renderer root; Project publication stays lazy and scoped. */
export const EditorGraphProvider = ({ children }: PropsWithChildren) => {
	const project = useEditorProject();
	const [owner, setOwnerFn] = useState<EditorGraphWorker>();
	const [failure, setFailureFn] = useState<GraphSession>();
	const [published, setPublishedFn] = useState<{
		readonly project: Project;
		readonly owner: EditorGraphWorker;
		readonly session: GraphSession;
	}>();
	useEffect(() => {
		const controller = new AbortController();
		void RendererRuntime.runPromise(
			Effect.gen(function* () {
				const worker = yield* createEditorGraphWorkerFx();
				setOwnerFn(worker);
				yield* Effect.never;
			}).pipe(Effect.scoped),
			{
				signal: controller.signal,
			},
		).catch((cause: unknown) => {
			if (!controller.signal.aborted)
				setFailureFn({
					status: "error",
					message: cause instanceof Error ? cause.message : String(cause),
				});
		});
		return () => controller.abort();
	}, []);
	useEffect(() => {
		if (owner === undefined) return;
		const controller = new AbortController();
		void RendererRuntime.runPromise(
			Effect.gen(function* () {
				const scope = yield* Scope.Scope;
				// Cache the scope-owned fiber, not the first query's interruptible wait.
				// Closing/replacing the Project cancels admission; one abandoned view does not.
				const publicationFx = yield* Effect.cached(
					Effect.suspend(() => owner.publishFx(project)).pipe(Effect.forkIn(scope)),
				);
				const worker: EditorGraphSnapshot = {
					queryFx: (query) =>
						publicationFx.pipe(
							Effect.uninterruptible,
							Effect.flatMap(Fiber.join),
							Effect.flatMap((snapshot) => snapshot.queryFx(query)),
						),
				};
				setPublishedFn({
					project,
					owner,
					session: {
						status: "ready",
						worker,
					},
				});
				yield* Effect.never;
			}).pipe(Effect.scoped),
			{
				signal: controller.signal,
			},
		).catch((cause: unknown) => {
			if (!controller.signal.aborted)
				setPublishedFn({
					project,
					owner,
					session: {
						status: "error",
						message: cause instanceof Error ? cause.message : String(cause),
					},
				});
		});
		return () => controller.abort();
	}, [
		owner,
		project,
	]);
	const session =
		failure ??
		(published?.project === project && published.owner === owner
			? published.session
			: LoadingSession);
	return <EditorGraphContext value={session}>{children}</EditorGraphContext>;
};

export const useEditorGraphSession = () => useContext(EditorGraphContext);
