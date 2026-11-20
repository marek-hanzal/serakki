import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import type { PropsWithChildren } from "react";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { ButtonLink } from "~studio/studio-control/ui/ButtonLink";
/** Opens the exact owned Production recipe in the Item form. */
export const ProductionEditLink = ({
	children,
	dataUi = "StudioProductionLineEditLink",
	disabled = false,
	itemUid,
	productionUid,
}: PropsWithChildren<{
	readonly dataUi?: string;
	readonly disabled?: boolean;
	readonly itemUid: number;
	readonly productionUid: number;
}>) => {
	const studioEntry = useStudioEntry();

	const project = useStudioProject();
	return (
		<ButtonLink
			data-action={`edit item ${itemUid} production ${productionUid}`}
			from={studioEntry}
			disabled={disabled}
			to="./items/$itemUid/form/$sectionId"
			params={{
				projectId: project.projectId,
				itemUid,
				sectionId: "production",
			}}
			search={{
				productionUid,
			}}
			className="group inline-flex min-h-0 w-fit max-w-full flex-none items-center justify-start rounded-none border-0 bg-transparent p-0 text-left text-[inherit] font-[inherit] decoration-accent/55 underline-offset-4 shadow-none hover:border-transparent hover:bg-transparent hover:text-accent hover:underline active:bg-transparent"
			data-ui={dataUi}
		>
			<span className="inline-flex max-w-full min-w-0 items-center gap-1.5">{children}</span>
		</ButtonLink>
	);
};
