import { Trash2, X } from "lucide-react";
import type { ReactNode } from "react";
import { ModalStyle } from "~/primitive/constant/ModalStyle";
import { Button } from "~/primitive/ui/Button";
import { LinkButton } from "~/primitive/ui/LinkButton";
import { Overlay } from "~studio/studio-control/ui/Overlay";

/** Uses the same confirmation layout for destructive Studio detail actions. */
export const StudioDeleteDialog = ({
	actionName,
	children,
	confirmDataUi,
	confirmLabel = "Delete",
	dataUi,
	disabled,
	error,
	force = false,
	name,
	onCancelFn,
	onConfirmFn,
	pending,
	refusal,
	title,
	warning = "This cannot be undone.",
}: {
	readonly actionName: string;
	readonly children?: ReactNode;
	readonly confirmDataUi?: string;
	readonly confirmLabel?: string;
	readonly dataUi?: string;
	readonly disabled?: boolean;
	readonly error?: unknown;
	readonly force?: boolean;
	readonly name: string;
	readonly onCancelFn: () => void;
	readonly onConfirmFn: () => void;
	readonly pending: boolean;
	/** Why Confirm is unavailable; a newer publication can refuse an open confirmation. */
	readonly refusal?: string;
	readonly title: string;
	readonly warning?: ReactNode;
}) => (
	<Overlay
		onCloseFn={() => {
			if (!pending) onCancelFn();
		}}
	>
		<div
			className={`${ModalStyle.panel} w-full max-w-2xl p-[var(--ak-modal-padding)]`}
			data-ui={dataUi ?? "StudioDeleteDialog"}
		>
			<h2 className="text-lg font-semibold">{title}</h2>
			<p className="mt-2 text-sm font-semibold text-foreground">{name}</p>
			{children}
			<div className="mt-3 grid gap-2 rounded-lg border border-error-border bg-error-surface p-3 text-sm leading-6 text-error-foreground">
				{warning}
			</div>
			{refusal === undefined ? null : (
				<p
					className="mt-3 rounded-lg border border-line bg-surface/70 p-3 text-sm font-semibold text-foreground"
					data-ui="StudioDeleteDialogRefusal"
				>
					{refusal}
				</p>
			)}
			{error === undefined ? null : (
				<p className="mt-3 rounded-lg border border-error-border bg-error-surface p-3 text-sm text-error-foreground">
					{error instanceof Error ? error.message : String(error)}
				</p>
			)}
			<div className="mt-6 flex items-center justify-between gap-4">
				<LinkButton
					data-action={`cancel ${actionName} deletion`}
					className="inline-flex items-center gap-1.5"
					disabled={pending}
					onClick={onCancelFn}
				>
					<X className="size-4" />
					Cancel
				</LinkButton>
				<Button
					data-action={`confirm ${force ? "forced " : ""}${actionName} deletion`}
					className="shrink-0 gap-1.5"
					disabled={pending || disabled || refusal !== undefined}
					cursorIntent={pending ? "progress" : undefined}
					data-ui={confirmDataUi}
					onClick={onConfirmFn}
				>
					<Trash2 className="size-4" />
					{confirmLabel}
				</Button>
			</div>
		</div>
	</Overlay>
);
