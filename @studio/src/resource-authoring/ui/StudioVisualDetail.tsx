import { StudioSectionTitle } from "~studio/authoring-shell/ui/StudioSectionTitle";
import { readDataUiFn } from "~studio/ui/fn/readDataUiFn";
import { StudioFormSectionDivider } from "~studio/studio-control/ui/StudioFormSectionDivider";
import { Markdown } from "~studio/ui/ui/Markdown";
import { formatForDisplay } from "@tanstack/react-hotkeys";
import { FileQuestion, Pencil } from "lucide-react";
import type { PropsWithChildren, ReactNode } from "react";

import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioPageHelp } from "~studio/authoring-shell/ui/StudioPageHelp";
import { StudioSectionBar } from "~studio/authoring-shell/ui/StudioSectionBar";
import { StudioSectionNavigation } from "~studio/authoring-shell/ui/StudioSectionNavigation";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { useStudioVisualDetailController } from "~studio/resource-authoring/ui/useStudioVisualDetailController";
import { StudioVisualTitle } from "~studio/resource-authoring/ui/StudioVisualTitle";
import { sectionLinkClassName } from "~studio/ui/constant/sectionLinkClassName";
import { PrimaryButtonLink } from "~studio/ui/ui/PrimaryButtonLink";
import { LinkButtonLink } from "~studio/ui/ui/LinkButtonLink";
import { ShortcutLabel } from "~studio/ui/ui/ShortcutLabel";
import { Status } from "~studio/ui/ui/Status";
import { Tooltip } from "~studio/ui/ui/Tooltip";

export namespace StudioVisualDetail {
	export interface Props extends useStudioVisualDetailController.Props {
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
	query,
	resourceUid,
	sectionTitle,
	type,
}: PropsWithChildren<StudioVisualDetail.Props>) => {
	const studioEntry = useStudioEntry();
	const { projectId, resource, canEdit, editActionRef, sections } =
		useStudioVisualDetailController({
			filter,
			query,
			resourceUid,
			type,
		});
	const leading = (
		<StudioHistoryBackButton
			from={studioEntry}
			to={type === "artwork" ? "./artwork" : "./images"}
			params={{
				projectId,
			}}
			search={{
				filter,
				query,
			}}
		/>
	);
	if (resource === undefined)
		return (
			<StudioSectionPage
				header={
					<StudioSectionNavigation
						leading={leading}
						title={
							<StudioSectionTitle
								section={type === "artwork" ? "Artwork" : "Image"}
								name={resourceUid}
							/>
						}
					/>
				}
			>
				<Status
					dataUi={type === "artwork" ? "StudioArtworkNotFound" : "StudioImageNotFound"}
					description={
						<Markdown>
							{type === "artwork"
								? "This Artwork is not present in the project. Return to Artwork and choose an available entry."
								: "This Image is not present in the project. Return to Images and choose an available entry."}
						</Markdown>
					}
					icon={FileQuestion}
					title={type === "artwork" ? "Artwork not found" : "Image not found"}
				/>
			</StudioSectionPage>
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
							from={studioEntry}
							ref={editActionRef}
							disabled={!canEdit}
							to={
								type === "artwork"
									? "./artwork/$resourceUid/edit"
									: "./images/$resourceUid/edit"
							}
							params={{
								projectId,
								resourceUid,
							}}
							search={{
								filter,
								query,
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
										from={studioEntry}
										to={section.to}
										params={{
											projectId,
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
				{sectionTitle === undefined ? null : (
					<StudioFormSectionDivider title={sectionTitle} />
				)}
				{children}
			</div>
		</StudioSectionPage>
	);
};
