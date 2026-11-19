export const StudioMcpSections = [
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

export namespace StudioMcpSections {
	export type Id = (typeof StudioMcpSections)[number]["id"];
}
