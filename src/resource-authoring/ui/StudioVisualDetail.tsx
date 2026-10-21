import { formatForDisplay } from "@tanstack/react-hotkeys";
import { FileQuestion, Pencil, WandSparkles } from "lucide-react";
import type { PropsWithChildren, ReactNode } from "react";

import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import { StudioSectionBar } from "~/authoring-shell/ui/StudioSectionBar";
import { StudioSectionNavigation } from "~/authoring-shell/ui/StudioSectionNavigation";
import { StudioSectionPage } from "~/authoring-shell/ui/StudioSectionPage";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { useStudioVisualDetailController } from "~/resource-authoring/ui/useStudioVisualDetailController";
import { StudioFormError } from "~/authoring-session/ui/StudioFormError";
import { ItemHeaderTitle } from "~/item-authoring/ui/ItemHeaderTitle";
import { Mx } from "~/translation/ui/Mx";
import { Tx } from "~/translation/ui/Tx";
import { useTranslator } from "~/translation/ui/useTranslator";
import { sectionLinkClassName } from "~/ui/constant/sectionLinkClassName";
import { PrimaryButtonLink } from "~/ui/ui/PrimaryButtonLink";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";
import { LinkButton } from "~/ui/ui/LinkButton";
import { ShortcutLabel } from "~/ui/ui/ShortcutLabel";
import { Status } from "~/ui/ui/Status";
import { Tooltip } from "~/ui/ui/Tooltip";

export namespace StudioVisualDetail {
	export interface Props extends useStudioVisualDetailController.Props {
		readonly contentMode?: "scroll" | "viewport";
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
	type,
}: PropsWithChildren<StudioVisualDetail.Props>) => {
	const studioEntry = useStudioEntry();
	const translator = useTranslator();
	const {
		projectId,
		resource,
		canEdit,
		editActionRef,
		sections,
		optimizeAvailable,
		optimizing,
		optimizeError,
		optimizeFn,
	} = useStudioVisualDetailController({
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
						title={<h1 className="truncate text-xl font-semibold">{resourceUid}</h1>}
					/>
				}
			>
				<Status
					dataUi={type === "artwork" ? "StudioArtworkNotFound" : "StudioImageNotFound"}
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
			</StudioSectionPage>
		);
	return (
		<StudioSectionPage
			contentMode={contentMode}
			header={
				<StudioSectionNavigation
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
							<Tx label="Edit" />
						</PrimaryButtonLink>
					}
				/>
			}
			secondaryNavigation={
				<>
					<StudioSectionBar
						actions={
							<>
								{optimizeAvailable ? (
									<LinkButton
										data-action={`optimize ${type} ${resourceUid}`}
										data-ui="StudioVisualOptimize"
										className="inline-flex items-center gap-1.5 text-muted"
										disabled={!canEdit || optimizing}
										cursorIntent={optimizing ? "progress" : undefined}
										onClick={optimizeFn}
									>
										<WandSparkles className="size-4" />
										<Tx label="Optimize" />
									</LinkButton>
								) : null}
								{extraActions}
							</>
						}
						help={<StudioPageHelp {...help} />}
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
					{optimizeError === undefined ? null : (
						<div className="px-3 pb-3">
							<StudioFormError error={optimizeError} />
						</div>
					)}
				</>
			}
		>
			{children}
		</StudioSectionPage>
	);
};
