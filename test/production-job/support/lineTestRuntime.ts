export const existsWhen = (itemUid: number) => {
	return {
		query: {
			distance: "far" as const,
			selector: {
				itemUid,
				type: "item" as const,
			},
		},
		type: "range" as const,
		min: 1,
	};
};
