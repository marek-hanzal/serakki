import { formatMcpToolCallFn } from "~studio/authoring-mcp/fn/formatMcpToolCallFn";

/** Page calls preserve the search scope and point only to pages with results. */
export const readCollectionPageCallsFn = <
	Input extends {
		readonly page: number;
		readonly token?: string | undefined;
	},
>(
	name: string,
	input: Input,
	token: string,
	totalPages: number,
) => {
	const { token: _requestedToken, ...scope } = input;
	const previousPage = Math.min(input.page - 1, totalPages);
	const calls = {
		...(previousPage > 0
			? {
					previous: {
						name,
						arguments: {
							...scope,
							token,
							page: previousPage,
						},
					},
				}
			: {}),
		...(input.page < totalPages
			? {
					continue: {
						name,
						arguments: {
							...scope,
							token,
							page: input.page + 1,
						},
					},
				}
			: {}),
	};
	const { previous, continue: next } = calls;
	const pageLines = [
		...(previous === undefined
			? []
			: [
					`Previous page: ${previous.arguments.page}`,
					`Previous: ${formatMcpToolCallFn(previous)}`,
				]),
		...(next === undefined
			? []
			: [
					`Next page: ${next.arguments.page}`,
					`Continue: ${formatMcpToolCallFn(next)}`,
				]),
	];
	return {
		calls,
		pageLines,
	};
};
