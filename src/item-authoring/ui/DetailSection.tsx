import type { ReactNode } from "react";
import { EditorFormSectionDivider } from "~/editor-control/ui/EditorFormSectionDivider";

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
		<EditorFormSectionDivider
			title={title}
			description={description}
		/>
		{children}
	</section>
);
