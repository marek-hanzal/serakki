import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { StudioGraphSnapshot } from "~studio/graph/type/StudioGraphSnapshot";
import { Cause, Exit, Option } from "effect";
import { useEffect, useState } from "react";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioGraphSession } from "~studio/graph/ui/useStudioGraphSession";
import type { GraphQuerySchema } from "~studio/graph/schema/GraphQuerySchema";
import type { StudioGraphQueryState } from "~studio/graph/type/StudioGraphQueryState";

/** Cancels obsolete requests and never renders a result against another live revision or query. */
export const useStudioGraphQuery = (query: GraphQuerySchema.Type): StudioGraphQueryState => {
	const project = useStudioProject();
	const session = useStudioGraphSession();
	const [settled, setSettledFn] = useState<{
		readonly project: ProjectPayloadSchema.Type;
		readonly worker: StudioGraphSnapshot;
		readonly query: GraphQuerySchema.Type;
		readonly state:
			| StudioGraphQueryState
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
