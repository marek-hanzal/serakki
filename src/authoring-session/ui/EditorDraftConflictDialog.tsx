import { Save, X } from "lucide-react";

import type { useEditorDraftSession } from "~/authoring-session/ui/useEditorDraftSession";
import { Tx } from "~/translation/ui/Tx";
import { PrimaryButton } from "~/ui/ui/PrimaryButton";
import { LinkButton } from "~/ui/ui/LinkButton";
import { Overlay } from "~/ui/ui/Overlay";

/** Confirms an exact fresh write snapshot above an optional pending leave decision. */
export const EditorDraftConflictDialog = ({
	confirmation,
}: {
	readonly confirmation?: useEditorDraftSession.Confirmation;
}) =>
	confirmation === undefined ? null : (
		<Overlay
			layer="confirmation"
			onCloseFn={confirmation.cancelFn}
		>
			<div
				data-ui="EditorDraftConflictDialog"
				className="w-full max-w-md rounded-2xl border border-line-strong bg-modal p-6 text-foreground shadow-2xl"
			>
				<h2 className="text-lg font-semibold">
					<Tx label="Changes were saved while you were editing" />
				</h2>
				<p className="mt-2 text-sm leading-6 text-muted">
					<Tx label="Save your draft over the current version? Changes to the same settings or entry may be overwritten. Other entries will be kept." />
				</p>
				<div className="mt-6 flex items-center justify-between gap-4">
					<LinkButton
						data-action="cancel saving draft"
						className="inline-flex items-center gap-1.5"
						onClick={confirmation.cancelFn}
					>
						<X className="size-4" />
						<Tx label="Cancel" />
					</LinkButton>
					<PrimaryButton
						data-action="save draft"
						className="gap-1.5"
						onClick={confirmation.saveFn}
					>
						<Save className="size-4" />
						<Tx label="Save" />
					</PrimaryButton>
				</div>
			</div>
		</Overlay>
	);
