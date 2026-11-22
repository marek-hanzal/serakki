import type { PropsWithChildren, ReactNode } from "react";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { Scrollable } from "~/primitive/ui/Scrollable";
import { StudioDraftConflictDialog } from "~studio/authoring-session/ui/StudioDraftConflictDialog";
import { StudioDraftUnavailableNotice } from "~studio/authoring-session/ui/StudioDraftUnavailableNotice";
import { StudioPageHelp } from "~studio/authoring-shell/ui/StudioPageHelp";
import { StudioSectionNavigation } from "~studio/authoring-shell/ui/StudioSectionNavigation";
import { StudioSectionNavigationSeparator } from "~studio/authoring-shell/ui/StudioSectionNavigationSeparator";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { StudioFormActions } from "~studio/studio-control/ui/StudioFormActions";
import { StudioFormContent } from "~studio/studio-control/ui/StudioFormContent";
import { StudioFormLayout } from "~studio/studio-control/ui/StudioFormLayout";
import { StudioFormLock } from "~studio/studio-control/ui/StudioFormLock";
import { useStudioFormSave } from "~studio/studio-control/ui/useStudioFormSave";

type Props = PropsWithChildren<
	{
		readonly alignment?: "left" | "center";
		readonly contentMode?: "scroll" | "viewport";
		readonly detail?: ReactNode;
		readonly layout?: "form" | "workspace";
		readonly help?: StudioPageHelp.Content;
		readonly leading?: ReactNode;
		readonly notice?: ReactNode;
		readonly rootCard?: boolean;
		readonly secondaryNavigation?: ReactNode;
		readonly tabs?: ReactNode;
		readonly title?: ReactNode;
	} & useStudioFormSave.Props
>;

/** Keeps routed form chrome mounted while only the active form section changes. */
export const StudioFormSectionPage = (props: Props) => {
	const {
		alignment,
		children,
		detail,
		layout = "form",
		help,
		leading,
		rootCard,
		secondaryNavigation,
		tabs,
		title,
	} = props;
	const scrollPanes = layout === "form" && detail !== undefined;
	const contentMode = scrollPanes ? "viewport" : (props.contentMode ?? "scroll");
	const save = useStudioFormSave(props);
	const notice = save.missing ? <StudioDraftUnavailableNotice /> : props.notice;
	const content = (
		<>
			{notice}
			<StudioFormContent
				error={save.error}
				fill={contentMode === "viewport"}
				rootCard={rootCard}
				saveFn={save.saveFn}
			>
				<StudioFormLock saving={save.saving}>{children}</StudioFormLock>
			</StudioFormContent>
		</>
	);
	return (
		<StudioSectionPage
			contentClassName="data-[ui-content-mode=scroll]:px-6 data-[ui-content-mode=scroll]:py-0"
			contentMode={contentMode}
			secondaryNavigation={secondaryNavigation}
			header={
				<StudioSectionNavigation
					leading={leading}
					title={title}
					tabs={tabs}
					action={
						<div className="flex items-center gap-3">
							{help === undefined ? null : (
								<>
									<StudioPageHelp {...help} />
									<StudioSectionNavigationSeparator />
								</>
							)}
							<StudioFormActions {...save} />
						</div>
					}
				/>
			}
		>
			{/* This decision settles the pending Save, so it must stay outside the locked body. */}
			<StudioDraftConflictDialog confirmation={save.confirmation} />
			<Scrollable
				axis={
					contentMode === "viewport" && layout === "form" && !scrollPanes
						? "vertical"
						: "none"
				}
				className="data-[ui-content-mode=viewport]:h-full data-[ui-content-mode=viewport]:px-6 data-[ui-layout=workspace]:overflow-hidden data-[ui-layout=workspace]:[scrollbar-gutter:stable]"
				{...readDataUiFn({
					dataUi: "StudioFormViewport",
					state: {
						contentMode,
						layout,
					},
				})}
			>
				{layout === "form" ? (
					<StudioFormLayout
						alignment={alignment}
						detail={detail}
						fill={contentMode === "viewport"}
						scrollPanes={scrollPanes}
					>
						{content}
					</StudioFormLayout>
				) : (
					<div
						className="grid w-full min-w-0 gap-3 data-[ui-content-mode=viewport]:flex data-[ui-content-mode=viewport]:h-full data-[ui-content-mode=viewport]:min-h-0 data-[ui-content-mode=viewport]:flex-col"
						{...readDataUiFn({
							dataUi: "StudioFormContentWidth",
							state: {
								contentMode,
							},
						})}
					>
						{content}
					</div>
				)}
			</Scrollable>
		</StudioSectionPage>
	);
};
