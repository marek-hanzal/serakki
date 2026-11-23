import type { PropsWithChildren, ReactNode } from "react";

import { FormSectionDivider } from "~studio/studio-control/ui/FormSectionDivider";

interface StudioFormSectionProps extends PropsWithChildren {
	readonly action?: ReactNode;
	readonly description?: ReactNode;
	readonly required?: boolean;
	readonly title: string;
	readonly variant?: "primary" | "secondary";
}

/** Owns the gap between a section heading and its content; the parent spaces sections. */
export const StudioFormSection = ({
	action,
	children,
	description,
	required = false,
	title,
	variant,
}: StudioFormSectionProps) => (
	<section
		className="grid min-w-0 gap-3"
		data-ui="StudioFormSection"
	>
		<FormSectionDivider
			action={action}
			description={description}
			required={required}
			title={title}
			variant={variant}
		/>
		{children}
	</section>
);
