import type { CSSProperties, PropsWithChildren, ReactNode } from "react";

export const workspaceTabClassName =
	"ak-workspace-tab inline-flex size-11 min-h-0 shrink-0 items-center justify-center rounded-lg border border-transparent bg-transparent p-0 shadow-none transition-none hover:bg-surface-raised data-[ui-current=true]:border-accent data-[ui-current=true]:bg-accent data-[ui-current=true]:text-accent-contrast data-[ui-current=true]:hover:bg-accent-hover";

/** Keeps workspace tabs above commands in the same fixed rail across Editor and Hub. */
export const WorkspaceNavigation = ({
	children,
	commands,
	dataUi,
	style,
}: PropsWithChildren<{
	readonly commands: ReactNode;
	readonly dataUi: string;
	readonly style?: CSSProperties;
}>) => (
	<aside
		className="relative z-20 flex min-h-0 w-16 flex-col items-center gap-2 border-r border-line bg-[var(--ak-editor-background)] p-2"
		data-ui={dataUi}
		style={style}
	>
		<nav className="ak-workspace-tabs flex min-h-0 flex-col items-center gap-1">{children}</nav>
		<div className="mt-auto flex flex-col items-center gap-2">{commands}</div>
	</aside>
);
