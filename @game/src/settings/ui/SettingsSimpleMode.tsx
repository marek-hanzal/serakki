import { useGameTranslation } from "~/game-language/ui/useGameTranslation";

import { useModelContext } from "~/settings/ui/useModelContext";
import { usePlayerSettings } from "~/settings/ui/usePlayerSettings";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { readControlCursorSemanticFn } from "~/primitive/fn/readControlCursorSemanticFn";

/** The same global choice is rendered in launcher and in-game Settings. */
export const SettingsSimpleMode = ({ disabled }: { readonly disabled: boolean }) => {
	const { translate } = useGameTranslation();
	const model = useModelContext();
	const player = usePlayerSettings();
	const pending = model.status.kind === "pending";
	return (
		<div data-ui="SettingsSimpleMode">
			<label
				className="ak-list-row ak-list-row-interactive flex cursor-pointer items-center justify-between gap-4 px-4 py-3"
				{...readDataUiFn({
					dataUi: "SettingsSimpleModeControl",
					state: {
						cursor: readControlCursorSemanticFn({
							disabled: disabled,
							intent: pending ? "progress" : undefined,
						}),
					},
				})}
			>
				<span className="text-sm font-semibold text-foreground">
					{translate("Simple mode")}
				</span>
				<input
					type="checkbox"
					checked={player.simpleModePreference}
					className="size-5 shrink-0 accent-accent"
					disabled={disabled}
					onChange={(event) =>
						player.setSimpleModePreferenceFn(event.currentTarget.checked)
					}
				/>
			</label>
		</div>
	);
};
