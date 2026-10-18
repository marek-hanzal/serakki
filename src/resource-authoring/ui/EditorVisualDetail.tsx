import { resolvePath } from "@tanstack/react-router";
import { useStudioEntry } from "~/editor-entry/ui/StudioEntry";
import { formatForDisplay } from "@tanstack/react-hotkeys";
import { FileQuestion, Pencil } from "lucide-react";
import type { PropsWithChildren, ReactNode } from "react";

import { useEditorRetainedSource } from "~/authoring-session/ui/useEditorRetainedSource";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { EditorHistoryBackButton } from "~/authoring-shell/ui/EditorHistoryBackButton";
import { EditorPageHelp, type EditorPageHelpContent } from "~/authoring-shell/ui/EditorPageHelp";
import { EditorSectionBar } from "~/authoring-shell/ui/EditorSectionBar";
import { EditorSectionNavigation } from "~/authoring-shell/ui/EditorSectionNavigation";
import { EditorSectionPage } from "~/authoring-shell/ui/EditorSectionPage";
import { useEditorEditShortcut } from "~/authoring-shell/ui/useEditorEditShortcut";
import {
	EditorArtworkDetailSections,
	type EditorArtworkDetailSection,
} from "~/artwork-authoring/type/EditorArtworkDetailSections";
import {
	EditorImageDetailSections,
	type EditorImageDetailSection,
} from "~/image-authoring/type/EditorImageDetailSections";
import { ItemHeaderTitle } from "~/item-authoring/ui/ItemHeaderTitle";
import { Mx } from "~/translation/ui/Mx";
import { Tx } from "~/translation/ui/Tx";
import { useTranslator } from "~/translation/ui/useTranslator";
import { sectionLinkClassName } from "~/ui/constant/SectionLinkClassName";
import { PrimaryButtonLink } from "~/ui/ui/Button";
import { LinkButtonLink } from "~/ui/ui/LinkButton";
import { ShortcutLabel } from "~/ui/ui/ShortcutLabel";
import { Status } from "~/ui/ui/Status";
import { Tooltip } from "~/ui/ui/Tooltip";
import { useSectionShortcuts } from "~/ui/ui/useSectionShortcuts";
import { useRouter, useRouterState } from "@tanstack/react-router";

export namespace EditorVisualDetail {
	export interface Props {
		readonly contentMode?: "scroll" | "viewport";
		readonly extraActions?: ReactNode;
		readonly filter: "all" | "unused" | "with-note";
		readonly help: EditorPageHelpContent;
		readonly query: string;
		readonly resourceUid: string;
		readonly type: "artwork" | "image";
	}
}

/** Shared Artwork/Image detail navigation; semantic owners supply their own content and actions. */
export const EditorVisualDetail = ({
	children,
	contentMode = "scroll",
	extraActions,
	filter,
	help,
	query,
	resourceUid,
	type,
}: PropsWithChildren<EditorVisualDetail.Props>) => {
	const studioEntry = useStudioEntry();

	const project = useEditorProject();
	const translator = useTranslator();
	const router = useRouter();
	const editActionRef = useEditorEditShortcut();
	const canonicalResource = project.resources.find(
		(entry) => entry.uid === resourceUid && entry.type === type,
	);
	const retainedResource = useEditorRetainedSource(
		JSON.stringify([
			project.projectId,
			type,
			resourceUid,
		]),
		canonicalResource,
	);
	const notesActive = useRouterState({
		select: (state) =>
			state.matches.at(-1)?.routeId ===
			(type === "artwork"
				? resolvePath(studioEntry, "./artwork/$resourceUid/detail/notes", "preserve")
				: resolvePath(studioEntry, "./images/$resourceUid/detail/notes", "preserve")),
	});
	// Retain the Notes shell, while its controller blocks writes to a deleted scope.
	const resource = canonicalResource ?? (notesActive ? retainedResource : undefined);
	const sections: ReadonlyArray<EditorArtworkDetailSection | EditorImageDetailSection> =
		type === "artwork" ? EditorArtworkDetailSections : EditorImageDetailSections;
	useSectionShortcuts<EditorArtworkDetailSection | EditorImageDetailSection>({
		enabled: canonicalResource !== undefined,
		options: sections,
		onSelectFn: (section) => {
			void router.navigate({
				from: studioEntry,
				to: section.to,
				params: {
					projectId: project.projectId,
					resourceUid,
				},
				search: {
					filter,
					query,
				},
			});
		},
	});
	const leading = (
		<EditorHistoryBackButton
			from={studioEntry}
			to={type === "artwork" ? "./artwork" : "./images"}
			params={{
				projectId: project.projectId,
			}}
			search={{
				filter,
				query,
			}}
		/>
	);
	if (resource === undefined)
		return (
			<EditorSectionPage
				header={
					<EditorSectionNavigation
						leading={leading}
						title={<h1 className="truncate text-xl font-semibold">{resourceUid}</h1>}
					/>
				}
			>
				<Status
					dataUi={type === "artwork" ? "EditorArtworkNotFound" : "EditorImageNotFound"}
					description={
						<Mx
							label={
								type === "artwork"
									? "Artwork missing description"
									: "Image missing description"
							}
						/>
					}
					icon={FileQuestion}
					title={translator.textFn(
						type === "artwork" ? "Artwork not found" : "Image not found",
					)}
				/>
			</EditorSectionPage>
		);
	return (
		<EditorSectionPage
			contentMode={contentMode}
			header={
				<EditorSectionNavigation
					leading={leading}
					title={
						<ItemHeaderTitle
							resourceUids={[
								resource.uid,
							]}
							title={resource.title}
						/>
					}
					action={
						<PrimaryButtonLink
							data-action={`edit ${type} ${resourceUid}`}
							from={studioEntry}
							ref={editActionRef}
							disabled={canonicalResource === undefined}
							to={
								type === "artwork"
									? "./artwork/$resourceUid/edit"
									: "./images/$resourceUid/edit"
							}
							params={{
								projectId: project.projectId,
								resourceUid,
							}}
							search={{
								filter,
								query,
							}}
							className="h-10 min-h-10 gap-2 px-3 py-2 text-sm"
						>
							<Pencil className="size-4" />
							<Tx label="Edit" />
						</PrimaryButtonLink>
					}
				/>
			}
			secondaryNavigation={
				<EditorSectionBar
					actions={extraActions}
					help={<EditorPageHelp {...help} />}
				>
					{sections.map((section) => {
						const label = translator.textFn(section.label);
						return (
							<Tooltip
								key={section.id}
								content={`${label} · ${formatForDisplay({
									key: section.shortcut,
								})}`}
								placement="bottom"
							>
								<LinkButtonLink
									data-action={`open ${type} ${section.label.toLowerCase()}`}
									from={studioEntry}
									to={section.to}
									params={{
										projectId: project.projectId,
										resourceUid,
									}}
									search={{
										filter,
										query,
									}}
									activeOptions={{
										exact: true,
									}}
									activeProps={{
										"data-ui-selected": true,
									}}
									inactiveProps={{
										"data-ui-selected": false,
									}}
									className={sectionLinkClassName}
								>
									<ShortcutLabel
										label={label}
										shortcut={section.shortcut}
									/>
								</LinkButtonLink>
							</Tooltip>
						);
					})}
				</EditorSectionBar>
			}
		>
			{children}
		</EditorSectionPage>
	);
};
