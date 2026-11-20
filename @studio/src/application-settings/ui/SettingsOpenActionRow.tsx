import { Button } from "~/primitive/ui/Button";

interface SettingsOpenActionRowProps {
	readonly dataUi: string;
	readonly title: string;
	readonly pending: boolean;
	readonly disabled?: boolean;
	readonly idleLabel: string;
	readonly onClickFn: () => void;
}

/** Settings-only row for a platform-owned directory open action. */
export const SettingsOpenActionRow = ({
	dataUi,
	title,
	pending,
	disabled = false,
	idleLabel,
	onClickFn,
}: SettingsOpenActionRowProps) => {
	return (
		<div
			className="ak-list-row flex items-center justify-between gap-4 px-4 py-3"
			data-ui={dataUi}
		>
			<span className="text-sm font-semibold text-foreground">{title}</span>
			<Button
				data-action={`open ${title.toLowerCase()}`}
				className="shrink-0"
				cursorIntent={pending ? "progress" : undefined}
				disabled={pending || disabled}
				onClick={onClickFn}
			>
				{idleLabel}
			</Button>
		</div>
	);
};
