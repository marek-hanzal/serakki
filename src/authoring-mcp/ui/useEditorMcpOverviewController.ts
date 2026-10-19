import { useAtom } from "@effect/atom-react";
import { useEffect } from "react";
import { Effect, Option } from "effect";
import { EditorMcp } from "~/authoring-mcp/service/EditorMcp";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { EditorMcpConfigurationSchema } from "~/authoring-mcp/schema/EditorMcpConfigurationSchema";
import type { EditorMcpOverviewSchema } from "~/authoring-mcp/schema/EditorMcpOverviewSchema";

import { EditorMcpCommandAtom } from "~/authoring-mcp/atom/EditorMcpCommandAtom";

export namespace useEditorMcpOverviewController {
	export interface Output {
		readonly commandError?: string;
		readonly configureFn: (
			configuration: EditorMcpConfigurationSchema.Type,
			onConfiguredFn: () => void,
		) => void;
		readonly overview?: EditorMcpOverviewSchema.Type;
		readonly pending: boolean;
		readonly startingLocal: boolean;
		readonly resetAuthFn: () => void;
		readonly startLocalFn: () => void;
		readonly startRemoteFn: () => void;
		readonly stopLocalFn: () => void;
		readonly stopRemoteFn: () => void;
	}
}

/** Owns the single renderer subscription and command admission for the MCP overview. */
export const useEditorMcpOverviewController = (): useEditorMcpOverviewController.Output => {
	const [state, dispatchFn] = useAtom(EditorMcpCommandAtom);
	const overview = "overview" in state ? state.overview : undefined;

	useEffect(() => {
		const mcp = Option.getOrUndefined(RendererRuntime.runSync(Effect.serviceOption(EditorMcp)));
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
				console.error("Serakki editor MCP overview subscription failed.", cause);
		});
		return () => controller.abort();
	}, [
		dispatchFn,
	]);

	const executeFn = (
		command: EditorMcpCommandAtom.Command & {
			readonly type: "execute";
		},
	) => {
		dispatchFn(command);
	};

	return {
		commandError: state.kind === "error" ? state.message : undefined,
		configureFn: (configuration, onConfiguredFn) => {
			dispatchFn({
				type: "configure",
				configuration,
				onConfiguredFn,
			});
		},
		overview,
		startingLocal: state.kind === "pending" && state.action === "start-local",
		pending: state.kind === "loading" || state.kind === "pending",
		resetAuthFn: () =>
			executeFn({
				type: "execute",
				command: "reset-remote-auth",
			}),
		startLocalFn: () =>
			executeFn({
				type: "execute",
				command: "start-local",
			}),
		startRemoteFn: () =>
			executeFn({
				type: "execute",
				command: "start-remote",
			}),
		stopLocalFn: () =>
			executeFn({
				type: "execute",
				command: "stop-local",
			}),
		stopRemoteFn: () =>
			executeFn({
				type: "execute",
				command: "stop-remote",
			}),
	};
};
