import type { CSSProperties, PropsWithChildren, ReactNode } from "react";
import { Scrollable } from "~/primitive/ui/Scrollable";

/** Keeps workspace tabs above commands in the same fixed rail across Studio and Hub. */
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
		className="relative z-20 flex min-h-0 w-20 flex-col items-center gap-2 border-r border-line bg-[var(--ak-studio-background)] p-2"
		data-ui={dataUi}
		style={style}
	>
		<Scrollable
			as="nav"
			className="ak-workspace-tabs flex min-h-0 w-full flex-col items-center gap-1 [scrollbar-width:none]!"
		>
			{children}
		</Scrollable>
		<div className="mt-auto flex w-full shrink-0 flex-col items-center gap-2">{commands}</div>
	</aside>
);
