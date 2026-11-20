/** Sorts presentation labels without changing the authored catalog or option identities. */
export const sortOptionsByLabelFn = <
	Option extends {
		readonly label: string;
	},
>(
	options: readonly Option[],
): readonly Option[] => {
	const collator = new Intl.Collator("en", {
		numeric: true,
		sensitivity: "base",
	});
	return options.toSorted((left, right) => collator.compare(left.label, right.label));
};
