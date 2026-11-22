import { Save, Undo2 } from "lucide-react";
import { LinkButton } from "~/primitive/ui/LinkButton";
import { PrimaryButton } from "~/primitive/ui/PrimaryButton";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import type { useStudioFormSave } from "~studio/studio-control/ui/useStudioFormSave";

/** A form's Discard and Save buttons; clicks pass the Shell's navigation admission. */
export const StudioFormActions = ({
	discardFn,
	saveEnabled,
	saving,
	saveFn,
}: Pick<useStudioFormSave.Output, "discardFn" | "saveEnabled" | "saving" | "saveFn">) => {
	const navigation = useStudioShellNavigation();
	const locked = saving || !navigation.enabled;
	return (
		<div className="flex items-center gap-3">
			<LinkButton
				data-action="discard changes"
				className="inline-flex h-10 items-center gap-1.5 text-sm"
				disabled={locked}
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
				disabled={!saveEnabled || locked}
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
