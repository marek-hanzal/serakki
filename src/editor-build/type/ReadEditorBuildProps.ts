export interface ReadEditorBuildProps {
	readonly contentHash: string;
	readonly expectedRevision: number;
	readonly projectId: string;
	/** Installation must match the current accepted native Project; export only pins the built bytes. */
	readonly requireCurrentProject?: boolean;
}
