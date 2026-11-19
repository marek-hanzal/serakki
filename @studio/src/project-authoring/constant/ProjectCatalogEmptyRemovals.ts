export const ProjectCatalogEmptyRemovals: {
	readonly identity: object;
	readonly deletedProjectIds: ReadonlySet<string>;
	readonly dismissedProjectRoots: ReadonlySet<string>;
} = {
	identity: {},
	deletedProjectIds: new Set(),
	dismissedProjectRoots: new Set(),
};
