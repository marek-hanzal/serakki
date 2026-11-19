/** Canonical filesystem paths below the independent Studio data root. */
export interface StudioUserDataPaths {
	readonly root: string;
	readonly diagnostics: string;
	readonly preferences: string;
	readonly incidents: string;
	readonly catalog: string;
	readonly projects: string;
	readonly runtime: string;
}
