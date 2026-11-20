// long-file: 260 lines; one routed form chrome: draft or direct save state, the Save/Discard actions and shortcuts and the locked body share one save lifecycle.
import { match, P } from "ts-pattern";
import { Scrollable } from "~/primitive/ui/Scrollable";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { StudioDraftConflictDialog } from "~studio/authoring-session/ui/StudioDraftConflictDialog";
import { StudioDraftUnavailableNotice } from "~studio/authoring-session/ui/StudioDraftUnavailableNotice";
import type { useStudioCatalogEntryDraft } from "~studio/authoring-session/ui/useStudioCatalogEntryDraft";
import type { useStudioDraftSession } from "~studio/authoring-session/ui/useStudioDraftSession";
import { useStudioSaveShortcut } from "~studio/studio-control/ui/useStudioSaveShortcut";
import { useStudioDiscardShortcut } from "~studio/studio-control/ui/useStudioDiscardShortcut";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { Save, Undo2 } from "lucide-react";
import { useCallback, type PropsWithChildren, type ReactNode, type SyntheticEvent } from "react";
import { StudioSectionNavigation } from "~studio/authoring-shell/ui/StudioSectionNavigation";
import { StudioSectionNavigationSeparator } from "~studio/authoring-shell/ui/StudioSectionNavigationSeparator";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { StudioPageHelp } from "~studio/authoring-shell/ui/StudioPageHelp";
import { PrimaryButton } from "~/primitive/ui/PrimaryButton";
import { LinkButton } from "~/primitive/ui/LinkButton";
import { StudioFormContent } from "~studio/studio-control/ui/StudioFormContent";
import { StudioFormLayout } from "~studio/studio-control/ui/StudioFormLayout";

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
				className="inline-flex h-10 items-center gap-1.5 text-sm"
				disabled={saving || !navigation.enabled}
				cursorIntent={saving ? "progress" : undefined}
				onClick={() => {
					if (navigation.canNavigateFn()) void discardFn().catch(() => undefined);
				}}
			>
				<Undo2 className="size-4" />
				Discard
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
				Save
			</PrimaryButton>
		</div>
	);
};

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
	} & (
		| {
				readonly draft: useStudioCatalogEntryDraft.State;
				readonly confirmation?: never;
				readonly discardFn?: never;
				readonly discardLetterEnabled?: never;
				readonly error?: never;
				readonly saveEnabled?: never;
				readonly saveFn?: never;
				readonly saving?: never;
		  }
		| {
				readonly draft?: never;
				readonly confirmation?: useStudioDraftSession.Confirmation;
				readonly discardFn: () => Promise<void>;
				readonly discardLetterEnabled?: boolean;
				readonly error: unknown;
				readonly saveEnabled: boolean;
				readonly saveFn: () => Promise<boolean>;
				readonly saving: boolean;
		  }
	)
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
	const { confirmation, error, saving, saveFn, saveEnabled, discardLetterEnabled } = match(props)
		.with(
			{
				draft: P.select(P.not(undefined)),
			},
			(draft) => ({
				confirmation: draft.confirmation,
				error: draft.error,
				saving: draft.pending,
				saveFn: draft.saveFn,
				saveEnabled: (draft.isNew || draft.dirty) && draft.canSave,
				discardLetterEnabled: draft.isNew,
			}),
		)
		.otherwise((direct) => ({
			confirmation: direct.confirmation,
			error: direct.error,
			saving: direct.saving,
			saveFn: direct.saveFn,
			saveEnabled: direct.saveEnabled,
			discardLetterEnabled: direct.discardLetterEnabled ?? true,
		}));
	const draftDiscardFn = props.draft?.discardFn;
	const directDiscardFn = props.discardFn;
	const discardFn = useCallback(async () => {
		if (draftDiscardFn !== undefined) draftDiscardFn();
		else await directDiscardFn?.();
	}, [
		draftDiscardFn,
		directDiscardFn,
	]);
	const notice = props.draft?.missing ? <StudioDraftUnavailableNotice /> : props.notice;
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
	const content = (
		<>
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
