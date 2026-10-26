import { useModelContext } from "~/application-settings/ui/useModelContext";
import { CursorSize } from "~/application-settings/constant/CursorSize";
import { BuiltinGameCursors } from "~/game-scene/constant/BuiltinGameCursors";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { RangeControl } from "~/ui/ui/RangeControl";

/** One size control with a passive built-in preview; gameplay retains its own cursor ownership. */
export const SettingsCursorSize = () => {
	const model = useModelContext();
	const { translate } = useGameTranslation();
	return (
		<section
			className="ak-list-row grid grid-cols-[minmax(0,1fr)_6rem] items-center gap-6 px-4 py-3"
			data-ui="SettingsCursorSize"
		>
			<span className="grid min-w-0 gap-3">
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
				<span className="relative h-4 text-xs text-muted">
					<span className="absolute left-0">50%</span>
					<span
						className="absolute -translate-x-1/2"
						style={{
							left: `${((CursorSize.default - CursorSize.min) / (CursorSize.max - CursorSize.min)) * 100}%`,
						}}
					>
						100% = {CursorSize.default} px
					</span>
					<span className="absolute right-0">200%</span>
				</span>
			</span>
			<span
				className="grid size-24 place-items-center"
				data-ui="SettingsCursorPreview"
			>
				<img
					src={BuiltinGameCursors.default.url}
					alt=""
					draggable={false}
					className="select-none object-contain drop-shadow-cursor"
					style={{
						width: model.cursorSize,
						height: model.cursorSize,
					}}
				/>
			</span>
		</section>
	);
};
