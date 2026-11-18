import type { ReactNode } from "react";

/** Distinguishes the Studio section from the name of the record opened within it. */
export const StudioSectionTitle = ({
	section,
	name,
	leading,
	dataUi = "StudioSectionTitle",
}: {
	readonly section: string;
	readonly name?: string | number;
	readonly leading?: ReactNode;
	readonly dataUi?: string;
}) => (
	<h1
		className="flex min-w-0 items-center gap-2 text-xl font-semibold"
		data-ui={dataUi}
	>
		{leading}
		<span
			className="shrink-0 whitespace-nowrap rounded-md bg-accent/10 px-2 py-1 text-accent"
			data-ui="StudioSectionTitleLabel"
		>
			{section}
		</span>
		{name === undefined ? null : (
			<>
				<span className="shrink-0 text-subtle">·</span>
				<span className="truncate">{name}</span>
			</>
		)}
	</h1>
);
