import type { ReactNode } from "react";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";

export const DetailSection = ({
	children,
	description,
	title,
}: {
	readonly children: ReactNode;
	readonly description?: ReactNode;
	readonly title: string;
}) => (
	<section className="grid gap-3">
		<StudioFormSectionDivider
			title={title}
			description={description}
		/>
		{children}
	</section>
);
