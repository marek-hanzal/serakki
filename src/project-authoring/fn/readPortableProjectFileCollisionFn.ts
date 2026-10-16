/** Finds the first path alias on case-insensitive, Unicode-normalizing filesystems. */
export const readPortableProjectFileCollisionFn = (targets: readonly string[]) => {
	const admitted = new Map<string, string>();
	for (const target of targets) {
		const key = target.normalize("NFD").toLowerCase();
		const previous = admitted.get(key);
		if (previous !== undefined)
			return {
				previous,
				target,
			};
		admitted.set(key, target);
	}
	return undefined;
};
