import { useGameTranslation } from "~/game-language/ui/useGameTranslation";

import { useModelContext } from "~/application-settings/ui/useModelContext";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { readControlCursorSemanticFn } from "~/primitive/fn/readControlCursorSemanticFn";

/** The same global choice is rendered in launcher and in-game Settings. */
export const SettingsSimpleMode = ({ disabled }: { readonly disabled: boolean }) => {
	const { translate } = useGameTranslation();
	const model = useModelContext();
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
					checked={model.simpleModePreference}
					className="size-5 shrink-0 accent-accent"
					disabled={disabled}
					onChange={(event) =>
						model.setSimpleModePreferenceFn(event.currentTarget.checked)
					}
				/>
			</label>
		</div>
	);
};
