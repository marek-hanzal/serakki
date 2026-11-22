import type { CallToolResult } from "@modelcontextprotocol/server";
import { Effect } from "effect";
import { isMatching, P } from "ts-pattern";
import { escapeJsonLineSeparatorsFn } from "~/single-line-text/fn/escapeJsonLineSeparatorsFn";
import { StudioToolAnnotations } from "~studio/authoring-mcp/constant/StudioToolAnnotations";
import { formatBoardCommandResponseFn } from "~studio/authoring-mcp/fn/formatBoardCommandResponseFn";
import { formatMcpErrorFn } from "~studio/authoring-mcp/fn/formatMcpErrorFn";
import { createCatalogInputSchemaFx } from "~studio/authoring-mcp/fx/createCatalogInputSchemaFx";
import { resolveSchemaIdFx } from "~studio/authoring-mcp/fx/resolveSchemaIdFx";
import { BoardCommandInputSchema } from "~studio/authoring-mcp/schema/BoardCommandInputSchema";
import type { StudioMcpConfigTools } from "~studio/authoring-mcp/type/StudioMcpConfigTools";
import type { StudioMcpProjectExecution } from "~studio/authoring-mcp/type/StudioMcpProjectExecution";
import type { StudioMcpRepositoryRunPromiseFn } from "~studio/authoring-mcp/type/StudioMcpRepositoryRunPromiseFn";
import type { BoardCommandBatchResultSchema } from "~studio/studio-command/schema/BoardCommandBatchResultSchema";
import { BoardCommandRequestFailureSchema } from "~studio/studio-command/schema/BoardCommandRequestFailureSchema";
import { BoardCommandStepSchema } from "~studio/studio-command/schema/BoardCommandStepSchema";

export namespace registerBoardToolsFx {
	export interface Props
		extends Pick<StudioMcpConfigTools, "server" | "readProjectFx">,
			Pick<StudioMcpProjectExecution, "boardCommandFx"> {
		readonly runPromiseFn: StudioMcpRepositoryRunPromiseFn;
	}
}

const pngDataUrl = /^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/u;

const readBoardCommandResultFn = (result: BoardCommandBatchResultSchema.Type) => {
	const screenshots: CallToolResult["content"] = [];
	const screenshotPublicationErrors: Array<{
		id: string;
		error: string;
	}> = [];
	for (const screenshot of result.screenshots) {
		const label = `Screenshot for command ID ${escapeJsonLineSeparatorsFn(JSON.stringify(screenshot.id))}`;
		const data = pngDataUrl.exec(screenshot.dataUrl)?.[1];
		if (data === undefined) {
			const error = "The Board screenshot is not PNG data.";
			screenshotPublicationErrors.push({
				id: screenshot.id,
				error,
			});
			screenshots.push({
				type: "text",
				text: `${label} could not be published: ${error} Earlier successful commands remain committed.`,
			});
			continue;
		}
		screenshots.push(
			{
				type: "text",
				text: `${label} (image/png, ${Buffer.byteLength(data, "base64")} bytes).`,
			},
			{
				type: "image",
				data,
				mimeType: "image/png",
			},
		);
	}
	const isError = result.status === "failed" || screenshotPublicationErrors.length > 0;
	const status = isError ? "failed" : "success";
	const failure = isMatching(
		{
			failure: P._,
		},
		result,
	)
		? result.failure
		: undefined;
	const executionStatus = failure?.executionStatus ?? result.status;
	return {
		content: [
			{
				type: "text",
				text: `Result status: ${status}\n\nBoard execution status: ${executionStatus}\n\n${result.text}`,
			},
			...screenshots,
		],
		isError,
		structuredContent: {
			status,
			executionStatus,
			...(failure === undefined
				? {}
				: {
						failure,
					}),
			steps: result.steps,
			screenshotPublicationErrors,
		},
	} satisfies CallToolResult;
};

/** Board command execution; screenshot publication follows its settlement. */
export const registerBoardToolsFx = Effect.fn("registerBoardToolsFx")(function* ({
	server,
	readProjectFx,
	boardCommandFx,
	runPromiseFn,
}: registerBoardToolsFx.Props) {
	server.registerTool(
		"board_command",
		{
			annotations: StudioToolAnnotations.replace,
			description: `Run ordered commands on the ephemeral Board; optional atMs schedules rows locally. camera uses an absolute pose, pointer uses continuous Board cells with optional itemUid, and button uses {down}. reset optionally accepts {spaceUid} to start a fresh Board there without changing Project Start. response:text omits structured duplication, response:full (default) keeps typed results. runtime data.sections selects counters/position/jobs for one itemId; omitted sections retain full diagnostics. board, instances, runtime and line_status steps only read; show_space data:{space} explicitly displays an already initialized exact runtime Space ID (not authored UID), waits for the rendered target, and never initializes, resets or advances simulation. board data may be omitted; auto-opens Board with draft Save/Discard/Cancel admission. Manual mode is required for mutations/Tick. relocate_item is an exact debug transfer to initialized targetSpace without Apply/Receive; requires an ephemeral session. set_time assigns game minutes without a Tick. screenshot waits for settled lighting when playback is stopped. Failure stops later steps without rollback; a failed step may have applied effects. Read a snapshot before recovery. In full responses, structuredContent owns step outcomes and screenshotPublicationErrors; executionStatus unknown and requested cancellation leave settlement unconfirmed. remove_item destroys owned Inventories; cancel_job does not refund material. Screenshots return PNGs. Result schemas: ${JSON.stringify(yield* resolveSchemaIdFx(BoardCommandStepSchema))}, ${JSON.stringify(yield* resolveSchemaIdFx(BoardCommandRequestFailureSchema))}.`,
			inputSchema: yield* createCatalogInputSchemaFx(BoardCommandInputSchema),
		},
		async (input, context) => {
			let dispatched = false;
			try {
				const result = await runPromiseFn(
					Effect.gen(function* () {
						const project = yield* readProjectFx();
						const { commands } = BoardCommandInputSchema.parse(input);
						dispatched = true;
						return yield* boardCommandFx(project.projectId, commands);
					}),
					context.mcpReq.signal,
				);
				// Publication runs after the cancellable Board dispatch has settled.
				return formatBoardCommandResponseFn(
					readBoardCommandResultFn(result),
					result,
					input.response,
				);
			} catch (cause) {
				if (context.mcpReq.signal.aborted) throw cause;
				const failure = {
					code: dispatched ? "transport" : "admission",
					executionStatus: dispatched ? "unknown" : "not_started",
					cancellation: "not_requested",
					message: formatMcpErrorFn(cause),
				} satisfies BoardCommandRequestFailureSchema.Type;
				return {
					isError: true,
					structuredContent: {
						status: "failed",
						executionStatus: failure.executionStatus,
						steps: [],
						screenshotPublicationErrors: [],
						failure,
					},
					content: [
						{
							type: "text" as const,
							text: `Result status: failed\n\nBoard execution status: ${failure.executionStatus}\n\nStudio operation failed: ${failure.message}`,
						},
					],
				};
			}
		},
	);
}, Effect.uninterruptible);
