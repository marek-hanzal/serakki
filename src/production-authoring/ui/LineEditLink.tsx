import { useStudioEntry } from "~/editor-entry/ui/useStudioEntry";
import type { PropsWithChildren } from "react";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { ButtonLink } from "~/ui/ui/ButtonLink";
import type { SectionId } from "~/item-authoring/type/SectionId";

/** Opens the form section that owns the selected authored line. */
export const LineEditLink = ({
	children,
	dataUi = "EditorProductionLineEditLink",
	disabled = false,
	itemUid,
	lineUid,
	sectionId,
}: PropsWithChildren<{
	readonly dataUi?: string;
	readonly disabled?: boolean;
	readonly itemUid: string;
	readonly lineUid: string;
	readonly sectionId: SectionId;
}>) => {
	const studioEntry = useStudioEntry();

	const project = useEditorProject();
	return (
		<ButtonLink
			data-action={`edit item ${itemUid} line ${lineUid ?? sectionId}`}
			from={studioEntry}
			disabled={disabled}
			to="./editor/items/$itemUid/form/$sectionId"
			params={{
				projectId: project.projectId,
				itemUid,
				sectionId,
			}}
			search={{
				lineUid,
			}}
			className="group inline-flex min-h-0 w-fit max-w-full flex-none items-center justify-start rounded-none border-0 bg-transparent p-0 text-left text-[inherit] font-[inherit] decoration-accent/55 underline-offset-4 shadow-none hover:border-transparent hover:bg-transparent hover:text-accent hover:underline active:bg-transparent"
			data-ui={dataUi}
		>
			<span className="inline-flex max-w-full min-w-0 items-center gap-1.5">{children}</span>
		</ButtonLink>
	);
};
