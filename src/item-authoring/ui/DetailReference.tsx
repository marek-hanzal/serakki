import { useStudioEntry } from "~/editor-entry/ui/useStudioEntry";
import type { ReactNode } from "react";
import { ButtonLink } from "~/ui/ui/ButtonLink";
import { EditorItemThumbnail } from "~/authoring-form/ui/EditorItemThumbnail";
import type { SectionId } from "~/item-authoring/type/SectionId";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import type { ItemConnectionFilterSchema } from "~/graph/schema/ItemConnectionFilterSchema";
import { Tx } from "~/translation/ui/Tx";

/** Links one known item reference to the requested detail section. */
export const DetailReference = ({
	itemUid,
	description,
	eyebrow,
	search = {},
	sectionId = "identity",
	stretched = false,
}: {
	readonly itemUid: string;
	readonly description?: ReactNode;
	readonly eyebrow?: ReactNode;
	readonly search?: {
		readonly filter?: ItemConnectionFilterSchema.Type;
	};
	readonly sectionId?: SectionId;
	readonly stretched?: boolean;
}) => {
	const studioEntry = useStudioEntry();

	const project = useEditorProject();
	const item = project.config.itemById.get(itemUid);
	if (item === undefined)
		return (
			<span className="min-w-0 break-all font-mono text-sm font-medium text-muted">
				{eyebrow}
				{itemUid} <Tx label="Missing item marker" />
			</span>
		);
	return (
		<ButtonLink
			data-action={`open item ${item.uid} ${sectionId}`}
			from={studioEntry}
			to="./editor/items/$itemUid/detail/$sectionId"
			params={{
				itemUid: item.uid,
				projectId: project.projectId,
				sectionId,
			}}
			search={search}
			className={`group min-h-0 min-w-0 justify-start gap-3 border-0 bg-transparent p-0 text-left shadow-none hover:bg-transparent${stretched ? " flex-1 before:absolute before:inset-0 before:content-['']" : ""}`}
		>
			<EditorItemThumbnail
				className="rounded-lg bg-surface/45 transition-colors group-hover:bg-accent/8"
				imageClassName="p-0.5"
				resourceUids={item.artwork.default}
				size="sm"
			/>
			<span className="min-w-0">
				{eyebrow === undefined ? null : (
					<span className="block [&>span]:transition-colors group-hover:[&>span]:text-accent">
						{eyebrow}
					</span>
				)}
				<span className="block truncate font-medium text-foreground transition-colors group-hover:text-accent">
					{item.title}
				</span>
				{description === undefined ? null : (
					<span className="mt-0.5 block whitespace-normal text-xs font-normal text-muted transition-colors group-hover:text-accent">
						{description}
					</span>
				)}
			</span>
		</ButtonLink>
	);
};
