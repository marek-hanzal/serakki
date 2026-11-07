import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import type { PropsWithChildren } from "react";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { ButtonLink } from "~/ui/ui/ButtonLink";
import type { SectionId } from "~/item-authoring/type/SectionId";

export namespace LineEditLink {
	export interface Target {
		readonly sectionId: SectionId;
		readonly productionUid?: string;
		readonly reactionUid?: string;
		readonly intervalUid?: string;
		readonly interaction?: number;
	}
}

/** Opens the form section that owns the selected authored line. */
export const LineEditLink = ({
	children,
	dataUi = "StudioProductionLineEditLink",
	disabled = false,
	itemUid,
	lineUid,
	productionUid,
	reactionUid,
	intervalUid,
	interaction,
	sectionId,
}: PropsWithChildren<
	{
		readonly dataUi?: string;
		readonly disabled?: boolean;
		readonly itemUid: string;
		readonly lineUid: string;
	} & LineEditLink.Target
>) => {
	const studioEntry = useStudioEntry();

	const project = useStudioProject();
	return (
		<ButtonLink
			data-action={`edit item ${itemUid} line ${productionUid ?? lineUid}`}
			from={studioEntry}
			disabled={disabled}
			to="./items/$itemUid/form/$sectionId"
			params={{
				projectId: project.projectId,
				itemUid,
				sectionId,
			}}
			search={{
				lineUid: productionUid === undefined ? lineUid : undefined,
				productionUid,
				reactionUid,
				intervalUid,
				interaction,
			}}
			className="group inline-flex min-h-0 w-fit max-w-full flex-none items-center justify-start rounded-none border-0 bg-transparent p-0 text-left text-[inherit] font-[inherit] decoration-accent/55 underline-offset-4 shadow-none hover:border-transparent hover:bg-transparent hover:text-accent hover:underline active:bg-transparent"
			data-ui={dataUi}
		>
			<span className="inline-flex max-w-full min-w-0 items-center gap-1.5">{children}</span>
		</ButtonLink>
	);
};
