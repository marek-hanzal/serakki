import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { useSettingsSimpleModeController } from "~/application-settings/ui/useSettingsSimpleModeController";

interface SettingsSimpleModeProps extends useSettingsSimpleModeController.Props {}

export const SettingsSimpleMode = (props: SettingsSimpleModeProps) => {
	const { translate } = useGameTranslation();
	const model = useSettingsSimpleModeController(props);
	return (
		<div data-ui="SettingsSimpleMode">
			<label className="ak-list-row ak-list-row-interactive flex cursor-pointer items-center justify-between gap-4 px-4 py-3">
				<span className="grid gap-1">
					<span className="text-sm font-semibold text-foreground">
						{translate("Simple mode")}
					</span>
					<span className="text-sm leading-5 text-muted">
						{translate(
							"Keep merge targets clear and dim unrelated items while dragging.",
						)}
					</span>
					<span className="text-xs text-muted">
						{translate("These options belong only to this saved game.")}
					</span>
				</span>
				<input
					type="checkbox"
					checked={model.enabled}
					className="size-5 shrink-0 accent-accent"
					disabled={model.blocked}
					onChange={(event) => model.setEnabledFn(event.currentTarget.checked)}
				/>
			</label>
			{model.failed ? (
				<p className="px-4 pb-3 text-xs text-danger">
					{translate("Simple mode could not be changed.")}
				</p>
			) : null}
		</div>
	);
};
