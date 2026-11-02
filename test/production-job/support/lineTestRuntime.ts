export const existsWhen = (itemUid: string) => {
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
