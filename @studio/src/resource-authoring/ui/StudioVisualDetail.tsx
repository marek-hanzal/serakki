import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { FormSectionDivider } from "~studio/studio-control/ui/FormSectionDivider";
import { formatForDisplay } from "@tanstack/react-hotkeys";
import { Pencil } from "lucide-react";
import type { PropsWithChildren, ReactNode } from "react";

import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioPageHelp } from "~studio/authoring-shell/ui/StudioPageHelp";
import { StudioSectionBar } from "~studio/authoring-shell/ui/StudioSectionBar";
import { StudioSectionNavigation } from "~studio/authoring-shell/ui/StudioSectionNavigation";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { StudioVisualNotFound } from "~studio/resource-authoring/ui/StudioVisualNotFound";
import { useRouter } from "@tanstack/react-router";
import { P } from "ts-pattern";
import type { ArtworkCollectionFilterSchema } from "~studio/artwork-authoring/schema/ArtworkCollectionFilterSchema";
import type { ImageCatalogFilterSchema } from "~studio/image-authoring/schema/ImageCatalogFilterSchema";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioEditShortcut } from "~studio/authoring-shell/ui/useStudioEditShortcut";
import { StudioArtworkDetailSections } from "~studio/artwork-authoring/type/StudioArtworkDetailSections";
import { StudioImageDetailSections } from "~studio/image-authoring/type/StudioImageDetailSections";
import { useSectionShortcuts } from "~studio/studio-control/ui/useSectionShortcuts";
import { StudioVisualTitle } from "~studio/resource-authoring/ui/StudioVisualTitle";
import { sectionLinkClassName } from "~/primitive/constant/sectionLinkClassName";
import { PrimaryButtonLink } from "~/primitive/ui/PrimaryButtonLink";
import { LinkButtonLink } from "~/primitive/ui/LinkButtonLink";
import { ShortcutLabel } from "~studio/studio-control/ui/ShortcutLabel";
import { Tooltip } from "~/primitive/ui/Tooltip";

export namespace StudioVisualDetail {
	export interface Props {
		readonly filter: ArtworkCollectionFilterSchema.Type | ImageCatalogFilterSchema.Type;
		readonly resourceUid: number;
		readonly type: "artwork" | "image";
		readonly contentMode?: "scroll" | "viewport";
		readonly sectionTitle?: string;
		readonly extraActions?: ReactNode;
		readonly help: StudioPageHelp.Content;
	}
}

/** Shared Artwork/Image detail navigation; semantic owners supply their own content and actions. */
export const StudioVisualDetail = ({
	children,
	contentMode = "scroll",
	extraActions,
	filter,
	help,
	resourceUid,
	sectionTitle,
	type,
}: PropsWithChildren<StudioVisualDetail.Props>) => {
	const project = useStudioProject();
	const { projectId } = project;
	const router = useRouter();
	const editActionRef = useStudioEditShortcut();
	const resource = project.resources.find(
		(entry) => entry.uid === resourceUid && entry.type === type,
	);
	const sections: ReadonlyArray<
		StudioArtworkDetailSections.Section | StudioImageDetailSections.Section
	> = type === "artwork" ? StudioArtworkDetailSections : StudioImageDetailSections;
	useSectionShortcuts<StudioArtworkDetailSections.Section | StudioImageDetailSections.Section>({
		enabled: resource !== undefined,
		options: sections,
		route: {
			path:
				type === "artwork"
					? "/studio/$projectId/artwork/$resourceUid/detail"
					: "/studio/$projectId/images/$resourceUid/detail",
			params: {
				projectId,
				resourceUid,
			},
			// A missing search value reads as its route default.
			search: {
				filter: filter === "all" ? P.optional(P.union("all", null)) : filter,
			},
		},
		onSelectFn: (section) =>
			void router.navigate({
				to: section.to,
				params: {
					projectId,
					resourceUid,
				},
				search: {
					filter,
				},
			}),
	});
	const leading = (
		<StudioHistoryBackButton
			to={type === "artwork" ? "/studio/$projectId/artwork" : "/studio/$projectId/images"}
			params={{
				projectId,
			}}
			search={{
				filter,
			}}
		/>
	);
	if (resource === undefined)
		return (
			<StudioVisualNotFound
				filter={filter}
				resourceUid={resourceUid}
				type={type}
			/>
		);
	return (
		<StudioSectionPage
			contentMode={contentMode}
			header={
				<StudioSectionNavigation
					leading={leading}
					title={
						<StudioVisualTitle
							resourceUid={resource.uid}
							section={type === "artwork" ? "Artwork" : "Image"}
							title={resource.title}
						/>
					}
					action={
						<PrimaryButtonLink
							data-action={`edit ${type} ${resourceUid}`}
							ref={editActionRef}
							to={
								type === "artwork"
									? "/studio/$projectId/artwork/$resourceUid/edit"
									: "/studio/$projectId/images/$resourceUid/edit"
							}
							params={{
								projectId,
								resourceUid,
							}}
							search={{
								filter,
							}}
							className="h-10 min-h-10 gap-2 px-3 py-2 text-sm"
						>
							<Pencil className="size-4" />
							Edit
						</PrimaryButtonLink>
					}
				/>
			}
			secondaryNavigation={
				<>
					<StudioSectionBar
						actions={extraActions}
						help={<StudioPageHelp {...help} />}
					>
						{sections.map((section) => {
							const label = section.label;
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
										to={section.to}
										params={{
											projectId,
											resourceUid,
										}}
										search={{
											filter,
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
					</StudioSectionBar>
				</>
			}
		>
			<div
				className="grid min-h-0 gap-[var(--ak-viewport-gap)] data-[ui-content-mode=viewport]:h-full data-[ui-content-mode=viewport]:grid-rows-[minmax(0,1fr)] data-[ui-content-mode=viewport]:data-[ui-heading=true]:grid-rows-[auto_minmax(0,1fr)] data-[ui-content-mode=viewport]:px-6 data-[ui-content-mode=viewport]:pt-6"
				{...readDataUiFn({
					dataUi: "StudioVisualDetailContent",
					state: {
						contentMode,
						heading: sectionTitle !== undefined,
					},
				})}
			>
				{sectionTitle === undefined ? null : <FormSectionDivider title={sectionTitle} />}
				{children}
			</div>
		</StudioSectionPage>
	);
};
