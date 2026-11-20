import type { CallToolResult } from "@modelcontextprotocol/server";
import { Effect } from "effect";
import { isMatching, P } from "ts-pattern";
import { escapeJsonLineSeparatorsFn } from "~/game-config-diagnostic/fn/escapeJsonLineSeparatorsFn";
import { StudioToolAnnotations } from "~studio/authoring-mcp/constant/StudioToolAnnotations";
import { formatBoardCommandResponseFn } from "~studio/authoring-mcp/fn/formatBoardCommandResponseFn";
import { formatMcpErrorFn } from "~studio/authoring-mcp/fn/formatMcpErrorFn";
import { createCatalogInputSchemaFx } from "~studio/authoring-mcp/fx/createCatalogInputSchemaFx";
import type { createMcpEvidenceFx } from "~studio/authoring-mcp/fx/createMcpEvidenceFx";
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
		readonly readProjectContextEpochFn: () => number;
		readonly publishBoardEvidenceFx: createMcpEvidenceFx.Output["publishFx"];
		/** Retains one PNG for its listener download URL; throws when it cannot be published. */
		readonly storeBoardScreenshotFn: (
			projectId: string,
			dataUrl: string,
		) => {
			readonly token: string;
			readonly bytes: Buffer;
		};
		readonly requestOrigin: string | undefined;
		readonly runPromiseFn: StudioMcpRepositoryRunPromiseFn;
	}
}

const publishBoardCommandResultFx = (
	storeBoardScreenshotFn: registerBoardToolsFx.Props["storeBoardScreenshotFn"],
	projectId: string,
	result: BoardCommandBatchResultSchema.Type,
	requestOrigin: string | undefined,
) =>
	Effect.sync(() => {
		const screenshots: CallToolResult["content"] = [];
		const screenshotPublicationErrors: Array<{
			id: string;
			error: string;
		}> = [];
		for (const screenshot of result.screenshots) {
			try {
				const stored = storeBoardScreenshotFn(projectId, screenshot.dataUrl);
				const url =
					requestOrigin === undefined
						? undefined
						: new URL(`/api/board/screenshots/${stored.token}.png`, requestOrigin).href;
				screenshots.push({
					type: "text",
					text: `Screenshot for command ID ${escapeJsonLineSeparatorsFn(JSON.stringify(screenshot.id))} (image/png, ${stored.bytes.byteLength} bytes).${url === undefined ? "" : ` Download: ${url}`}`,
				});
				screenshots.push({
					type: "image",
					data: stored.bytes.toString("base64"),
					mimeType: "image/png",
				});
			} catch (cause) {
				const error = formatMcpErrorFn(cause);
				screenshotPublicationErrors.push({
					id: screenshot.id,
					error,
				});
				screenshots.push({
					type: "text",
					text: `Screenshot for command ID ${escapeJsonLineSeparatorsFn(JSON.stringify(screenshot.id))} could not be published: ${error}. Earlier successful commands remain committed.`,
				});
			}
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
	});

/** Board command execution; screenshot and evidence publication follow its settlement. */
export const registerBoardToolsFx = Effect.fn("registerBoardToolsFx")(function* ({
	server,
	readProjectFx,
	boardCommandFx,
	readProjectContextEpochFn,
	publishBoardEvidenceFx,
	storeBoardScreenshotFn,
	requestOrigin,
	runPromiseFn,
}: registerBoardToolsFx.Props) {
	server.registerTool(
		"board_command",
		{
			annotations: StudioToolAnnotations.replace,
			description: `Run ordered commands on the ephemeral Board; optional atMs schedules rows locally. camera uses an absolute pose, pointer uses continuous Board cells with optional itemUid, and button uses {down}. reset optionally accepts {spaceUid} to start a fresh Board there without changing Project Start. response:text omits structured duplication, response:full (default) keeps typed results. runtime data.sections selects counters/position/jobs for one itemId; omitted sections retain full diagnostics. board, instances, runtime and line_status steps only read; show_space data:{space} explicitly displays an already initialized exact runtime Space ID (not authored UID), waits for the rendered target, and never initializes, resets or advances simulation. board data may be omitted; auto-opens Board with draft Save/Discard/Cancel admission. Manual mode is required for mutations/Tick. relocate_item is an exact debug transfer to initialized targetSpace without Apply/Receive; requires an ephemeral session. set_time assigns game minutes without a Tick. screenshot waits for settled lighting when playback is stopped. Failure stops later steps without rollback; a failed step may have applied effects. Read a snapshot before recovery. In full responses, structuredContent owns step outcomes and screenshotPublicationErrors; executionStatus unknown and requested cancellation leave settlement unconfirmed. remove_item destroys owned Inventories; cancel_job does not refund material. Screenshots return PNGs/URLs. Set publishEvidence:true to capture commands and step outcomes as an evidence resource; its URI is returned in text and, for full responses, structuredContent.evidenceUri. Result schemas: ${JSON.stringify(yield* resolveSchemaIdFx(BoardCommandStepSchema))}, ${JSON.stringify(yield* resolveSchemaIdFx(BoardCommandRequestFailureSchema))}.`,
			inputSchema: yield* createCatalogInputSchemaFx(BoardCommandInputSchema),
		},
		async (input, context) => {
			let dispatched = false;
			try {
				const { projectId, result, capture } = await runPromiseFn(
					Effect.gen(function* () {
						const epoch = readProjectContextEpochFn();
						const project = yield* readProjectFx();
						const { commands, publishEvidence } = BoardCommandInputSchema.parse(input);
						dispatched = true;
						return {
							projectId: project.projectId,
							capture:
								publishEvidence === true
									? {
											epoch,
											commands,
										}
									: undefined,
							result: yield* boardCommandFx(project.projectId, commands),
						};
					}),
					context.mcpReq.signal,
				);
				// Publication runs after the cancellable Board dispatch has settled.
				const response = Effect.runSync(
					publishBoardCommandResultFx(
						storeBoardScreenshotFn,
						projectId,
						result,
						requestOrigin,
					),
				);
				const presentFn = (value: CallToolResult) =>
					formatBoardCommandResponseFn(value, result, input.response);
				if (capture === undefined) return presentFn(response);
				const evidence = Effect.runSync(
					publishBoardEvidenceFx({
						epoch: capture.epoch,
						projectId,
						segment: "batch",
						name: "Board batch evidence",
						text: JSON.stringify({
							projectId,
							commands: capture.commands,
							...response.structuredContent,
						}),
					}),
				);
				return presentFn({
					...response,
					structuredContent: {
						...response.structuredContent,
						...("uri" in evidence
							? {
									evidenceUri: evidence.uri,
								}
							: {
									evidenceUnavailable: evidence.unavailable,
								}),
					},
				});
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
