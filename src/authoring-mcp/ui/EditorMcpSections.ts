export const EditorMcpSections = [
	{
		id: "server",
		label: "Server",
		shortcut: "s",
	},
] as const satisfies ReadonlyArray<{
	readonly id: string;
	readonly label: string;
	readonly shortcut: string;
}>;

export namespace EditorMcpSections {
	export type Id = (typeof EditorMcpSections)[number]["id"];
}
