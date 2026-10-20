import { useEditorShellNavigation } from "~/authoring-shell/ui/useEditorShellNavigation";
import { EditorDraftConflictDialog } from "~/authoring-session/ui/EditorDraftConflictDialog";
import type { useEditorDraftSession } from "~/authoring-session/ui/useEditorDraftSession";
import { useEditorSaveShortcut } from "~/editor-control/ui/useEditorSaveShortcut";
import { useEditorDiscardShortcut } from "~/editor-control/ui/useEditorDiscardShortcut";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { Tx } from "~/translation/ui/Tx";
import { Save, Trash2 } from "lucide-react";
import type { PropsWithChildren, ReactNode, SyntheticEvent } from "react";
import { EditorSectionNavigation } from "~/authoring-shell/ui/EditorSectionNavigation";
import { EditorSectionNavigationSeparator } from "~/authoring-shell/ui/EditorSectionNavigationSeparator";
import { EditorSectionPage } from "~/authoring-shell/ui/EditorSectionPage";
import { EditorPageHelp } from "~/authoring-shell/ui/EditorPageHelp";
import { PrimaryButton } from "~/ui/ui/PrimaryButton";
import { LinkButton } from "~/ui/ui/LinkButton";
import { EditorFormContent } from "~/editor-control/ui/EditorFormContent";

const EditorFormActions = ({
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
	const navigation = useEditorShellNavigation();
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
export const EditorFormSectionPage = ({
	children,
	confirmation,
	contentMode = "scroll",
	discardFn,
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
	readonly confirmation?: useEditorDraftSession.Confirmation;
	readonly contentMode?: "scroll" | "viewport";
	readonly discardFn: () => Promise<void>;
	readonly error: unknown;
	readonly help?: EditorPageHelp.Content;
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
	const navigation = useEditorShellNavigation();
	const locked = saving || !navigation.enabled;
	useEditorDiscardShortcut({
		discardEnabled: !locked,
		discardFn,
	});
	useEditorSaveShortcut({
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
		<EditorSectionPage
			contentMode={contentMode}
			secondaryNavigation={secondaryNavigation}
			header={
				<EditorSectionNavigation
					leading={leading}
					title={title}
					tabs={tabs}
					action={
						<div className="flex items-center gap-3">
							{help === undefined ? null : (
								<>
									<EditorPageHelp {...help} />
									<EditorSectionNavigationSeparator />
								</>
							)}
							<EditorFormActions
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
			<EditorDraftConflictDialog confirmation={confirmation} />
			<div
				className="min-w-0 data-[ui-content-mode=viewport]:h-full data-[ui-content-mode=viewport]:min-h-0 data-[ui-content-mode=viewport]:overflow-y-auto data-[ui-content-mode=viewport]:p-3"
				{...readDataUiFn({
					dataUi: "EditorFormViewport",
					state: {
						contentMode,
					},
				})}
			>
				<div
					className="mx-auto grid w-3/4 min-w-0 gap-3 data-[ui-content-mode=viewport]:flex data-[ui-content-mode=viewport]:h-full data-[ui-content-mode=viewport]:min-h-0 data-[ui-content-mode=viewport]:flex-col"
					{...readDataUiFn({
						dataUi: "EditorFormContentWidth",
						state: {
							contentMode,
						},
					})}
				>
					{notice}
					<EditorFormContent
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
					</EditorFormContent>
				</div>
			</div>
		</EditorSectionPage>
	);
};
