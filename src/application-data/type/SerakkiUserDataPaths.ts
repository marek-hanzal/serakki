/** Canonical filesystem paths below the selected Serakki data root. */
export interface SerakkiUserDataPaths {
	readonly root: string;
	readonly diagnostics: string;
	readonly game: {
		readonly root: string;
		readonly games: string;
		readonly incidents: string;
		readonly preferences: string;
		readonly saves: string;
	};
	readonly editor: {
		readonly root: string;
		readonly catalog: string;
		readonly projects: string;
		readonly runtime: string;
	};
}
