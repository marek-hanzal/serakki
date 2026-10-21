import { Tx } from "~/translation/ui/Tx";

/** A missing projection cannot own disposal of a local edit. */
export const StudioDraftUnavailableNotice = ({
	dataUi = "StudioDraftUnavailable",
}: {
	readonly dataUi?: string;
}) => (
	<p
		className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm text-warning"
		data-ui={dataUi}
	>
		<Tx label="This entry is no longer available here. Your unsaved changes are still here. Copy what you need before discarding. Saving will not recreate a deleted entry." />
	</p>
);
