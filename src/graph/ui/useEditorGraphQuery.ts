import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { EditorGraphSnapshot } from "~/graph/worker/createEditorGraphWorkerFx";
import { Cause, Exit, Option } from "effect";
import { useEffect, useState } from "react";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { useEditorGraphSession } from "~/graph/ui/EditorGraphProvider";
import type { GraphQuerySchema } from "~/graph/schema/GraphQuerySchema";
import type { GraphResult } from "~/graph/type/GraphResult";

export type EditorGraphQueryState =
	| {
			readonly status: "loading";
	  }
	| {
			readonly status: "error";
			readonly message: string;
	  }
	| {
			readonly status: "ready";
			readonly result: GraphResult;
	  };

/** Cancels obsolete requests and never renders a result against another live revision or query. */
export const useEditorGraphQuery = (query: GraphQuerySchema.Type): EditorGraphQueryState => {
	const project = useEditorProject();
	const session = useEditorGraphSession();
	const [settled, setSettledFn] = useState<{
		readonly project: ProjectPayloadSchema.Type;
		readonly worker: EditorGraphSnapshot;
		readonly query: GraphQuerySchema.Type;
		readonly state:
			| EditorGraphQueryState
			| {
					readonly status: "failure";
					readonly cause: Cause.Cause<unknown>;
			  };
	}>();
	useEffect(() => {
		if (session.status !== "ready") return;
		const controller = new AbortController();
		void RendererRuntime.runPromiseExit(session.worker.queryFx(query), {
			signal: controller.signal,
		}).then((exit) => {
			if (controller.signal.aborted) return;
			setSettledFn({
				project,
				worker: session.worker,
				query,
				state: Exit.isSuccess(exit)
					? {
							status: "ready",
							result: exit.value,
						}
					: {
							status: "failure",
							cause: exit.cause,
						},
			});
		});
		return () => controller.abort();
	}, [
		project,
		query,
		session,
	]);
	if (session.status !== "ready") return session;
	if (
		settled?.project !== project ||
		settled.worker !== session.worker ||
		settled.query !== query
	)
		return {
			status: "loading",
		};
	if (settled.state.status !== "failure") return settled.state;
	const failure = readExactCauseFailureFn(settled.state.cause);
	if (Option.isNone(failure)) throw settled.state.cause;
	return {
		status: "error",
		message: failure.value instanceof Error ? failure.value.message : String(failure.value),
	};
};
