import type { CallToolResult } from "@modelcontextprotocol/server";
import { match, P } from "ts-pattern";
import { readSingleLineValueFn } from "~/game-config-diagnostic/fn/readSingleLineValueFn";
import { escapeJsonLineSeparatorsFn } from "~/game-config-diagnostic/fn/escapeJsonLineSeparatorsFn";
import type { BoardCommandBatchResultSchema } from "~/studio-board/schema/BoardCommandBatchResultSchema";

/** Text clients receive one representation; typed consumers retain the unchanged full receipt. */
export const formatBoardCommandResponseFn = (
	response: CallToolResult,
	result: BoardCommandBatchResultSchema.Type,
	mode: "full" | "text" | undefined,
): CallToolResult => {
	if (mode !== "text") return response;
	const { structuredContent, ...textResponse } = response;
	const evidence = match(structuredContent)
		.with(
			{
				evidenceUri: P.string,
			},
			({ evidenceUri }) => [
				`Evidence: ${evidenceUri}`,
			],
		)
		.with(
			{
				evidenceUnavailable: P.string,
			},
			({ evidenceUnavailable }) => [
				`Evidence unavailable: ${evidenceUnavailable}`,
			],
		)
		.otherwise(() => []);
	const details = result.steps.flatMap((step) =>
		match(step)
			.with(
				{
					status: "success",
					type: "runtime",
					result: {
						item: P._,
					},
				},
				() => [],
			)
			.with(
				{
					status: "success",
					type: "runtime",
				},
				(step) => [
					`Runtime ${readSingleLineValueFn(step.id)} (full diagnostics):\n${escapeJsonLineSeparatorsFn(JSON.stringify(step.result))}`,
				],
			)
			.with(
				{
					status: "success",
					type: "instances",
				},
				({ id, result }) => [
					`Instances ${readSingleLineValueFn(id)}:\n${
						result.instances
							.map(
								(item) =>
									`${readSingleLineValueFn(item.itemId)}; definition ${readSingleLineValueFn(item.itemUid)}; title ${readSingleLineValueFn(item.title)}; revision ${readSingleLineValueFn(item.revision)}; Space ${readSingleLineValueFn(item.location.space)} (${item.location.position.x}, ${item.location.position.y}); intervals: ${
										item.schedule === null
											? "none"
											: Object.entries(item.schedule)
													.map(
														([uid, clock]) =>
															`${readSingleLineValueFn(uid)} remaining ${clock.remainingMs} ms, pulse ${clock.pulseSequence}`,
													)
													.join("; ")
									}`,
							)
							.join("\n") || "none"
					}\nMissing requested identities: ${result.missingItemIds.map(readSingleLineValueFn).join(", ") || "none"}.`,
				],
			)
			.otherwise(() => []),
	);
	return {
		...textResponse,
		content: [
			...response.content,
			...[
				...details,
				...evidence,
			].map((text) => ({
				type: "text" as const,
				text,
			})),
		],
	};
};
