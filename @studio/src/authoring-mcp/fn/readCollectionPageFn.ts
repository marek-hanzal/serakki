/** One result page and its facts; the next call preserves the search scope and exists only while a later page has results. */
export const readCollectionPageFn = <
	Entry,
	Input extends {
		readonly page: number;
		readonly limit: number;
	},
>(
	name: string,
	input: Input,
	matches: readonly Entry[],
) => {
	const totalPages = Math.ceil(matches.length / input.limit);
	return {
		entries: matches.slice((input.page - 1) * input.limit, input.page * input.limit),
		page: {
			total: matches.length,
			page: input.page,
			totalPages,
			...(input.page < totalPages
				? {
						next: {
							name,
							arguments: {
								...input,
								page: input.page + 1,
							},
						},
					}
				: {}),
		},
	};
};
