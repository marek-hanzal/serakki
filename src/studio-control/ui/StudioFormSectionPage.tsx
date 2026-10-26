import { useStudioShellNavigation } from "~/authoring-shell/ui/useStudioShellNavigation";
import { StudioDraftConflictDialog } from "~/authoring-session/ui/StudioDraftConflictDialog";
import type { useStudioDraftSession } from "~/authoring-session/ui/useStudioDraftSession";
import { useStudioSaveShortcut } from "~/studio-control/ui/useStudioSaveShortcut";
import { useStudioDiscardShortcut } from "~/studio-control/ui/useStudioDiscardShortcut";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { Tx } from "~/translation/ui/Tx";
import { Save, Trash2 } from "lucide-react";
import type { PropsWithChildren, ReactNode, SyntheticEvent } from "react";
import { StudioSectionNavigation } from "~/authoring-shell/ui/StudioSectionNavigation";
import { StudioSectionNavigationSeparator } from "~/authoring-shell/ui/StudioSectionNavigationSeparator";
import { StudioSectionPage } from "~/authoring-shell/ui/StudioSectionPage";
import { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import { PrimaryButton } from "~/ui/ui/PrimaryButton";
import { LinkButton } from "~/ui/ui/LinkButton";
import { StudioFormContent } from "~/studio-control/ui/StudioFormContent";

const StudioFormActions = ({
	discardFn,
	saveEnabled,
	saving,
	saveFn,
}: {
	readonly discardFn: () => Promise<void>;
	readonly saveEnabled: boolean;
	readonly saving: boolean;
	readonly saveFn: () => Promise<boolean>;
}) => {
	const navigation = useStudioShellNavigation();
	return (
		<div className="flex items-center gap-3">
			<LinkButton
				data-action="discard changes"
				className="inline-flex items-center gap-1.5"
				disabled={saving || !navigation.enabled}
				cursorIntent={saving ? "progress" : undefined}
				onClick={() => {
					if (navigation.canNavigateFn()) void discardFn().catch(() => undefined);
				}}
			>
				<Trash2 className="size-4" />
				<Tx label="Discard" />
			</LinkButton>
			<PrimaryButton
				data-action="save changes"
				type="button"
				className="min-h-0 gap-1.5 px-4 py-2"
				disabled={!saveEnabled || saving || !navigation.enabled}
				cursorIntent={saving ? "progress" : undefined}
				onClick={() => {
					if (navigation.canNavigateFn()) void saveFn().catch(() => undefined);
				}}
			>
				<Save className="size-4" />
				<Tx label="Save" />
			</PrimaryButton>
		</div>
	);
};

/** Keeps routed form chrome mounted while only the active form section changes. */
export const StudioFormSectionPage = ({
	children,
	confirmation,
	contentMode = "scroll",
	discardFn,
	discardLetterEnabled = true,
	error,
	help,
	leading,
	notice,
	rootCard,
	saveEnabled,
	saveFn,
	saving,
	secondaryNavigation,
	tabs,
	title,
}: PropsWithChildren<{
	readonly confirmation?: useStudioDraftSession.Confirmation;
	readonly contentMode?: "scroll" | "viewport";
	readonly discardFn: () => Promise<void>;
	readonly discardLetterEnabled?: boolean;
	readonly error: unknown;
	readonly help?: StudioPageHelp.Content;
	readonly leading?: ReactNode;
	readonly notice?: ReactNode;
	readonly rootCard?: boolean;
	readonly saveEnabled: boolean;
	readonly saveFn: () => Promise<boolean>;
	readonly saving: boolean;
	readonly secondaryNavigation?: ReactNode;
	readonly tabs?: ReactNode;
	readonly title?: ReactNode;
}>) => {
	const navigation = useStudioShellNavigation();
	const locked = saving || !navigation.enabled;
	useStudioDiscardShortcut({
		discardEnabled: !locked,
		discardFn,
		letterEnabled: discardLetterEnabled,
	});
	useStudioSaveShortcut({
		saveEnabled: saveEnabled && !locked,
		saveFn,
	});
	const blockSavingInteractionFn = (event: SyntheticEvent<HTMLFieldSetElement>) => {
		if (!saving && navigation.canNavigateFn()) return;
		// React capture follows owned portals outside the native disabled fieldset.
		event.preventDefault();
		event.stopPropagation();
	};
	return (
		<StudioSectionPage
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
							<StudioFormActions
								discardFn={discardFn}
								saveEnabled={saveEnabled}
								saving={saving}
								saveFn={saveFn}
							/>
						</div>
					}
				/>
			}
		>
			{/* This decision settles the pending Save, so it must stay outside the locked body. */}
			<StudioDraftConflictDialog confirmation={confirmation} />
			<div
				className="min-w-0 data-[ui-content-mode=viewport]:h-full data-[ui-content-mode=viewport]:min-h-0 data-[ui-content-mode=viewport]:overflow-y-auto data-[ui-content-mode=viewport]:p-3"
				{...readDataUiFn({
					dataUi: "StudioFormViewport",
					state: {
						contentMode,
					},
				})}
			>
				<div
					className="mx-auto grid w-3/4 min-w-0 gap-3 data-[ui-content-mode=viewport]:flex data-[ui-content-mode=viewport]:h-full data-[ui-content-mode=viewport]:min-h-0 data-[ui-content-mode=viewport]:flex-col"
					{...readDataUiFn({
						dataUi: "StudioFormContentWidth",
						state: {
							contentMode,
						},
					})}
				>
					{notice}
					<StudioFormContent
						error={error}
						fill={contentMode === "viewport"}
						rootCard={rootCard}
						saveFn={saveFn}
					>
						<fieldset
							className="contents"
							disabled={locked}
							inert={locked}
							onClickCapture={blockSavingInteractionFn}
							onKeyDownCapture={blockSavingInteractionFn}
						>
							{children}
						</fieldset>
					</StudioFormContent>
				</div>
			</div>
		</StudioSectionPage>
	);
};
