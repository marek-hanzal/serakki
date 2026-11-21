import { Button } from "~/primitive/ui/Button";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";

interface SettingsOpenActionRowProps {
	readonly dataUi: string;
	readonly title: string;
	readonly description?: string;
	readonly pending: boolean;
	readonly disabled?: boolean;
	readonly idleLabel: string;
	readonly onClickFn: () => void;
}

/** Settings-only row for a platform-owned directory open action. */
export const SettingsOpenActionRow = ({
	dataUi,
	title,
	description,
	pending,
	disabled = false,
	idleLabel,
	onClickFn,
}: SettingsOpenActionRowProps) => {
	const { translate } = useGameTranslation();
	return (
		<div
			className="ak-list-row flex items-center justify-between gap-4 px-4 py-3"
			data-ui={dataUi}
		>
			<span className="grid gap-1">
				<span className="text-sm font-semibold text-foreground">{translate(title)}</span>
				{description === undefined ? null : (
					<span className="text-sm leading-5 text-muted">{translate(description)}</span>
				)}
			</span>
			<Button
				data-action={`open ${title.toLowerCase()}`}
				className="shrink-0"
				cursorIntent={pending ? "progress" : undefined}
				disabled={pending || disabled}
				onClick={onClickFn}
			>
				{translate(idleLabel)}
			</Button>
		</div>
	);
};
