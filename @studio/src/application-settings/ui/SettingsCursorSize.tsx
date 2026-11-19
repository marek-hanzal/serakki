import { useModelContext } from "~studio/application-settings/ui/useModelContext";
import { CursorSize } from "~/application-settings/constant/CursorSize";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { RangeControl } from "~studio/ui/ui/RangeControl";

/** Binds cursor scale to the shared range control. */
export const SettingsCursorSize = () => {
	const model = useModelContext();
	const { translate } = useGameTranslation();
	return (
		<section
			className="ak-list-row min-w-0 px-4 py-3"
			data-ui="SettingsCursorSize"
		>
			<RangeControl
				data-action="set cursor size"
				dataUi="CursorSizeControl"
				label={translate("Cursor size")}
				min={CursorSize.min}
				max={CursorSize.max}
				value={model.cursorSize}
				output={`${Math.round((model.cursorSize / CursorSize.default) * 100)}%`}
				disabled={model.blocked}
				onChangeFn={model.setCursorSizeFn}
			/>
		</section>
	);
};
