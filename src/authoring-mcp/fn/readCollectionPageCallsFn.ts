/** Page calls preserve the search scope and point only to pages with results. */
export const readCollectionPageCallsFn = <
	Input extends {
		readonly page: number;
	},
>(
	name: string,
	input: Input,
	totalPages: number,
) => {
	const previousPage = Math.min(input.page - 1, totalPages);
	return {
		...(previousPage > 0
			? {
					previous: {
						name,
						arguments: {
							...input,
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
							...input,
							page: input.page + 1,
						},
					},
				}
			: {}),
	};
};
