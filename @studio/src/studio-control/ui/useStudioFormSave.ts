import { match, P } from "ts-pattern";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { useStudioDiscardShortcut } from "~studio/studio-control/ui/useStudioDiscardShortcut";
import { useStudioSaveShortcut } from "~studio/studio-control/ui/useStudioSaveShortcut";
import type { useStudioCatalogEntryDraft } from "~studio/authoring-session/ui/useStudioCatalogEntryDraft";
import type { useStudioDraftSession } from "~studio/authoring-session/ui/useStudioDraftSession";

export namespace useStudioFormSave {
	/** A form saves through a catalogue draft or through its own direct save state. */
	export type Props =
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
		  };
	export interface Output {
		readonly confirmation?: useStudioDraftSession.Confirmation;
		readonly error: unknown;
		readonly saving: boolean;
		readonly saveEnabled: boolean;
		readonly saveFn: () => Promise<boolean>;
		readonly discardFn: () => Promise<void>;
		readonly discardLetterEnabled: boolean;
		/** The edited entry is gone and only a retained draft remains. */
		readonly missing: boolean;
	}
}

/** One form's Save/Discard state and shortcuts; a draft saves once new or dirty and keeps D for new entries. */
export const useStudioFormSave = (props: useStudioFormSave.Props): useStudioFormSave.Output => {
	const navigation = useStudioShellNavigation();
	const save: useStudioFormSave.Output = match(props)
		.with(
			{
				draft: P.select(P.not(undefined)),
			},
			(draft) => ({
				confirmation: draft.confirmation,
				error: draft.error,
				saving: draft.pending,
				saveEnabled: (draft.isNew || draft.dirty) && draft.canSave,
				saveFn: draft.saveFn,
				discardFn: async () => draft.discardFn(),
				discardLetterEnabled: draft.isNew,
				missing: draft.missing,
			}),
		)
		.otherwise((direct) => ({
			confirmation: direct.confirmation,
			error: direct.error,
			saving: direct.saving,
			saveEnabled: direct.saveEnabled,
			saveFn: direct.saveFn,
			discardFn: direct.discardFn,
			discardLetterEnabled: direct.discardLetterEnabled ?? true,
			missing: false,
		}));
	const locked = save.saving || !navigation.enabled;
	useStudioDiscardShortcut({
		discardEnabled: !locked,
		discardFn: save.discardFn,
		letterEnabled: save.discardLetterEnabled,
	});
	useStudioSaveShortcut({
		saveEnabled: save.saveEnabled && !locked,
		saveFn: save.saveFn,
	});
	return save;
};
