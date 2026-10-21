import { useAtom } from "@effect/atom-react";
import { useEffect } from "react";
import { Effect, Option } from "effect";
import { StudioMcp } from "~/authoring-mcp/service/StudioMcp";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { StudioMcpOverviewSchema } from "~/authoring-mcp/schema/StudioMcpOverviewSchema";

import { StudioMcpCommandAtom } from "~/authoring-mcp/atom/StudioMcpCommandAtom";

export namespace useStudioMcpOverviewController {
	export interface Output {
		readonly commandError?: string;
		readonly overview?: StudioMcpOverviewSchema.Type;
		readonly pending: boolean;
		readonly startingLocal: boolean;
		readonly startLocalFn: () => void;
		readonly stopLocalFn: () => void;
	}
}

/** Owns the single renderer subscription and command admission for the MCP overview. */
export const useStudioMcpOverviewController = (): useStudioMcpOverviewController.Output => {
	const [state, dispatchFn] = useAtom(StudioMcpCommandAtom);
	const overview = "overview" in state ? state.overview : undefined;

	useEffect(() => {
		const mcp = Option.getOrUndefined(RendererRuntime.runSync(Effect.serviceOption(StudioMcp)));
		if (mcp === undefined) return;
		const controller = new AbortController();
		void RendererRuntime.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					yield* mcp
						.subscribeOverviewFx((overview) => {
							if (!controller.signal.aborted)
								dispatchFn({
									type: "synchronize",
									overview,
								});
						})
						.pipe(
							Effect.onExit(() =>
								Effect.sync(() => {
									// Subscribe before seeding; a failed subscription still permits a finite read.
									if (!controller.signal.aborted)
										dispatchFn({
											type: "read",
										});
								}),
							),
						);
					yield* Effect.never;
				}),
			),
			{
				signal: controller.signal,
			},
		).catch((cause) => {
			if (!controller.signal.aborted)
				console.error("Serakki Studio MCP overview subscription failed.", cause);
		});
		return () => controller.abort();
	}, [
		dispatchFn,
	]);

	const executeFn = (
		command: StudioMcpCommandAtom.Command & {
			readonly type: "execute";
		},
	) => {
		dispatchFn(command);
	};

	return {
		commandError: state.kind === "error" ? state.message : undefined,
		overview,
		startingLocal: state.kind === "pending" && state.action === "start-local",
		pending: state.kind === "loading" || state.kind === "pending",
		startLocalFn: () =>
			executeFn({
				type: "execute",
				command: "start-local",
			}),
		stopLocalFn: () =>
			executeFn({
				type: "execute",
				command: "stop-local",
			}),
	};
};
