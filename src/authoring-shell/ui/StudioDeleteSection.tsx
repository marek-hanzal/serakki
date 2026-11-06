import { ShieldAlert, ShieldCheck, type LucideIcon } from "lucide-react";
import { type ReactNode, useState } from "react";
import { StudioDeleteDialog } from "~/authoring-shell/ui/StudioDeleteDialog";
import { DangerButton } from "~/ui/ui/DangerButton";
import { Status } from "~/ui/ui/Status";

interface DeleteConfirmation {
	readonly actionDataUi?: string;
	readonly actionName?: string;
	readonly label?: string;
	readonly name: string;
	readonly title?: string;
	readonly disabled?: boolean;
	readonly pending?: boolean;
	readonly onConfirmFn: () => void;
}

const StudioDeleteConfirmation = ({
	confirmation,
	description,
	entity,
}: {
	readonly confirmation: DeleteConfirmation;
	readonly description?: ReactNode;
	readonly entity: string;
}) => {
	const [open, setOpenFn] = useState(false);
	const { actionDataUi, actionName, disabled, label, name, onConfirmFn, pending, title } =
		confirmation;
	return (
		<>
			<DangerButton
				data-action={actionName ?? `delete ${entity}`}
				data-ui={actionDataUi}
				disabled={disabled || pending}
				cursorIntent={pending ? "progress" : undefined}
				onClick={() => setOpenFn(true)}
			>
				{label ?? "Delete"}
			</DangerButton>
			{open ? (
				<StudioDeleteDialog
					actionName={entity}
					name={name}
					title={title ?? `Delete ${entity}?`}
					confirmLabel={label}
					pending={false}
					disabled={disabled || pending}
					onCancelFn={() => setOpenFn(false)}
					onConfirmFn={() => {
						setOpenFn(false);
						onConfirmFn();
					}}
				>
					{description === undefined ? null : (
						<div className="mt-2 text-sm leading-6 text-muted">{description}</div>
					)}
				</StudioDeleteDialog>
			) : null}
		</>
	);
};

/** Presents the saved entity's delete eligibility and reference list. */
export const StudioDeleteSection = ({
	action,
	blockedCount = 0,
	blockersDataUi,
	children,
	confirmation,
	dataUi,
	description,
	entity,
	icon,
	stateDataUi,
	title,
}: {
	readonly action?: ReactNode;
	readonly blockedCount?: number;
	readonly blockersDataUi?: string;
	readonly children?: ReactNode;
	readonly confirmation?: DeleteConfirmation;
	readonly dataUi: string;
	readonly description?: ReactNode;
	readonly entity: string;
	readonly icon?: LucideIcon;
	readonly stateDataUi?: string;
	readonly title?: string;
}) => {
	const blocked = blockedCount > 0;
	const confirm = blocked ? undefined : confirmation;
	return (
		<section
			className="mx-auto grid w-3/4 min-w-0 gap-3"
			data-ui={dataUi}
		>
			<Status
				dataUi={stateDataUi ?? "StudioDeleteState"}
				size="large"
				variant="flat"
				icon={icon ?? (blocked ? ShieldAlert : ShieldCheck)}
				title={
					title ??
					(blocked
						? `This ${entity} cannot be deleted yet`
						: `This ${entity} can be deleted`)
				}
				description={
					description ??
					(blocked
						? `${blockedCount} ${blockedCount === 1 ? "use must be removed first." : "uses must be removed first."}`
						: undefined)
				}
				action={
					confirm === undefined ? (
						action
					) : (
						<StudioDeleteConfirmation
							key={confirm.name}
							confirmation={confirm}
							description={description}
							entity={entity}
						/>
					)
				}
			/>
			{children === undefined ? null : (
				<div
					className="ak-list grid"
					data-ui={blockersDataUi ?? "StudioDeleteReferences"}
				>
					{children}
				</div>
			)}
		</section>
	);
};
