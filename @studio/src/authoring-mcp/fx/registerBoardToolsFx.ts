import type { CallToolResult } from "@modelcontextprotocol/server";
import { Effect } from "effect";
import { isMatching, P } from "ts-pattern";
import { StudioToolAnnotations } from "~studio/authoring-mcp/constant/StudioToolAnnotations";
import { readMcpJsonResultFn } from "~studio/authoring-mcp/fn/readMcpJsonResultFn";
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

/** The Board receipt; image blocks follow the JSON text in `images` order. */
const readBoardCommandResultFn = (result: BoardCommandBatchResultSchema.Type): CallToolResult => {
	const images: string[] = [];
	const pngs: string[] = [];
	const screenshotPublicationErrors: Array<{
		id: string;
		error: string;
	}> = [];
	for (const screenshot of result.screenshots) {
		const data = pngDataUrl.exec(screenshot.dataUrl)?.[1];
		if (data === undefined) {
			screenshotPublicationErrors.push({
				id: screenshot.id,
				error: "The Board screenshot is not PNG data. Earlier successful commands remain committed.",
			});
			continue;
		}
		images.push(screenshot.id);
		pngs.push(data);
	}
	const isError = result.status === "failed" || screenshotPublicationErrors.length > 0;
	const failure = isMatching(
		{
			failure: P._,
		},
		result,
	)
		? result.failure
		: undefined;
	return {
		...readMcpJsonResultFn(
			{
				status: isError ? "failed" : "success",
				executionStatus: failure?.executionStatus ?? result.status,
				...(failure === undefined
					? {}
					: {
							failure,
						}),
				steps: result.steps,
				...(screenshotPublicationErrors.length === 0
					? {}
					: {
							screenshotPublicationErrors,
						}),
				...(images.length === 0
					? {}
					: {
							images,
						}),
			},
			pngs,
		),
		isError,
	};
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
			description: `Run ordered commands on the ephemeral Board; optional atMs schedules rows locally. camera uses an absolute pose, pointer uses continuous Board cells with optional itemUid, and button uses {down}. reset optionally accepts {spaceUid} to start a fresh Board there without changing Project Start. runtime data.sections selects counters/position/jobs for one itemId; omitted sections retain full diagnostics. board, instances, runtime and line_status steps only read; show_space data:{space} explicitly displays an already initialized exact runtime Space ID (not authored UID), waits for the rendered target, and never initializes, resets or advances simulation. board data may be omitted; auto-opens Board with draft Save/Discard/Cancel admission. Manual mode is required for mutations/Tick. relocate_item is an exact debug transfer to initialized targetSpace without Apply/Receive; requires an ephemeral session. set_time assigns timeOfDayMs, game milliseconds since midnight, without a Tick. screenshot waits for settled lighting when playback is stopped. Failure stops later steps without rollback; a failed step may have applied effects. Read a snapshot before recovery. The JSON receipt {status,executionStatus,failure?,steps,screenshotPublicationErrors?,images?} owns step outcomes; executionStatus unknown and requested cancellation leave settlement unconfirmed. remove_item destroys owned Inventories; cancel_job does not refund material. Screenshots follow as PNG image blocks in images order. Result schemas: ${JSON.stringify(yield* resolveSchemaIdFx(BoardCommandStepSchema))}, ${JSON.stringify(yield* resolveSchemaIdFx(BoardCommandRequestFailureSchema))}.`,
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
				return readBoardCommandResultFn(result);
			} catch (cause) {
				if (context.mcpReq.signal.aborted) throw cause;
				const failure = {
					code: dispatched ? "transport" : "admission",
					executionStatus: dispatched ? "unknown" : "not_started",
					cancellation: "not_requested",
					message: formatMcpErrorFn(cause),
				} satisfies BoardCommandRequestFailureSchema.Type;
				return {
					...readMcpJsonResultFn({
						status: "failed",
						executionStatus: failure.executionStatus,
						failure,
						steps: [],
					}),
					isError: true,
				};
			}
		},
	);
}, Effect.uninterruptible);
