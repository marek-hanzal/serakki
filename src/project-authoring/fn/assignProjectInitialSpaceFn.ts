/** Startup membership is separate from the Space definition and preserves authored order. */
export const assignProjectInitialSpaceFn = (
	uids: readonly string[],
	spaceUid: string,
	enabled: boolean,
): string[] => {
	if (!enabled) return uids.filter((uid) => uid !== spaceUid);
	if (uids.includes(spaceUid))
		return [
			...uids,
		];
	return [
		...uids,
		spaceUid,
	];
};
