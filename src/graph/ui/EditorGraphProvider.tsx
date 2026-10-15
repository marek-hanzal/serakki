import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { Cause, Effect, Exit, Fiber, Option, Scope } from "effect";
import { createContext, useContext, useEffect, useState, type PropsWithChildren } from "react";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";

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
interface FailedSession {
	readonly status: "failure";
	readonly cause: Cause.Cause<unknown>;
}

/** One route-owned worker under the renderer root; Project publication stays lazy and scoped. */
export const EditorGraphProvider = ({ children }: PropsWithChildren) => {
	const project = useEditorProject();
	const [owner, setOwnerFn] = useState<EditorGraphWorker>();
	const [failure, setFailureFn] = useState<FailedSession>();
	const [published, setPublishedFn] = useState<{
		readonly project: ProjectPayloadSchema.Type;
		readonly owner: EditorGraphWorker;
		readonly session: GraphSession | FailedSession;
	}>();
	useEffect(() => {
		const controller = new AbortController();
		void RendererRuntime.runPromiseExit(
			Effect.gen(function* () {
				const worker = yield* createEditorGraphWorkerFx();
				setOwnerFn(worker);
				yield* Effect.never;
			}).pipe(Effect.scoped),
			{
				signal: controller.signal,
			},
		).then((exit) => {
			if (!controller.signal.aborted && Exit.isFailure(exit))
				setFailureFn({
					status: "failure",
					cause: exit.cause,
				});
		});
		return () => controller.abort();
	}, []);
	useEffect(() => {
		if (owner === undefined) return;
		const controller = new AbortController();
		void RendererRuntime.runPromiseExit(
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
		).then((exit) => {
			if (!controller.signal.aborted && Exit.isFailure(exit))
				setPublishedFn({
					project,
					owner,
					session: {
						status: "failure",
						cause: exit.cause,
					},
				});
		});
		return () => controller.abort();
	}, [
		owner,
		project,
	]);
	let session =
		failure ??
		(published?.project === project && published.owner === owner
			? published.session
			: LoadingSession);
	if (session.status === "failure") {
		const failure = readExactCauseFailureFn(session.cause);
		if (Option.isNone(failure)) throw session.cause;
		session = {
			status: "error",
			message: failure.value instanceof Error ? failure.value.message : String(failure.value),
		};
	}
	return <EditorGraphContext value={session}>{children}</EditorGraphContext>;
};

export const useEditorGraphSession = () => useContext(EditorGraphContext);
