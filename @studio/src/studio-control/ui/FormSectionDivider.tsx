import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

import { InfoTooltip } from "~studio/studio-control/ui/InfoTooltip";

interface FormSectionDividerProps {
	readonly action?: ReactNode;
	readonly afterTitle?: ReactNode;
	readonly description?: ReactNode;
	readonly icon?: LucideIcon;
	readonly required?: boolean;
	readonly title: string;
	readonly variant?: "primary" | "secondary";
}

/** Owns the heading row only; the containing section owns vertical spacing. */
export const FormSectionDivider = ({
	action,
	afterTitle,
	description,
	icon: Icon,
	required = false,
	title,
	variant = "primary",
}: FormSectionDividerProps) => (
	<header
		className="flex min-w-0 items-center gap-3"
		data-ui="FormSectionDivider"
		data-variant={variant}
	>
		<div className="flex shrink-0 items-center gap-1">
			{Icon === undefined ? null : <Icon className="mr-1 size-5 shrink-0 text-accent" />}
			{variant === "primary" ? (
				<h2 className="text-xl font-semibold">{title}</h2>
			) : (
				<h3 className="text-lg font-semibold">{title}</h3>
			)}
			{required ? <span className="size-1.5 shrink-0 rounded-full bg-accent" /> : null}
			{description === undefined ? null : <InfoTooltip content={description} />}
		</div>
		{afterTitle === undefined ? null : <div className="min-w-0">{afterTitle}</div>}
		<span className="min-w-0 flex-1 border-t border-line/70" />
		{action === undefined ? null : <div className="shrink-0">{action}</div>}
	</header>
);
