import { SettingsSimpleMode } from "~/settings/ui/SettingsSimpleMode";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { SettingsLanguage } from "~/settings/ui/SettingsLanguage";
import { SettingsCursorSize } from "~/settings/ui/SettingsCursorSize";
import { SettingsWindowMode } from "~/settings/ui/SettingsWindowMode";
import { useModelContext } from "~/settings/ui/useModelContext";
import { usePlayerSettings } from "~/settings/ui/usePlayerSettings";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { readControlCursorSemanticFn } from "~/primitive/fn/readControlCursorSemanticFn";
import { Option } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";

/** Game's player preferences beside the shared window and cursor choices. */
export const SettingsGame = () => {
	const { translate } = useGameTranslation();

	const model = useModelContext();
	const player = usePlayerSettings();
	const tutorialSeen = Option.getOrUndefined(AsyncResult.value(player.tutorialSeen));
	const tutorialBlocked =
		model.blocked || !AsyncResult.isSuccess(player.tutorialSeen) || player.tutorialSeen.waiting;
	const cursorIntent = model.status.kind === "pending" ? "progress" : undefined;
	return (
		<section
			className="grid"
			data-ui="SettingsGame"
		>
			<SettingsWindowMode />
			<SettingsLanguage />
			<SettingsCursorSize />
			<label
				className="ak-list-row ak-list-row-interactive flex cursor-pointer items-center justify-between gap-4 px-4 py-3"
				{...readDataUiFn({
					dataUi: "SettingsTutorialSeen",
					state: {
						cursor: readControlCursorSemanticFn({
							disabled: tutorialBlocked,
							intent: player.tutorialSeen.waiting ? "progress" : cursorIntent,
						}),
					},
				})}
			>
				<span className="grid gap-1">
					<span className="text-sm font-semibold text-foreground">
						{translate("Tutorial completed")}
					</span>
				</span>
				<input
					type="checkbox"
					ref={(input) => {
						if (input !== null) input.indeterminate = tutorialSeen === undefined;
					}}
					checked={tutorialSeen ?? false}
					className="size-5 shrink-0 accent-accent"
					disabled={tutorialBlocked}
					onChange={(event) => player.setTutorialSeenFn(event.currentTarget.checked)}
				/>
			</label>
			{AsyncResult.isFailure(player.tutorialSeen) ? (
				<p className="px-4 pb-3 text-xs text-danger">
					{translate("Tutorial setting could not be loaded.")}
				</p>
			) : null}
			<SettingsSimpleMode disabled={model.blocked} />
			<label
				className="ak-list-row ak-list-row-interactive flex cursor-pointer items-center justify-between gap-4 px-4 py-3 data-[ui-pending=true]:cursor-progress"
				{...readDataUiFn({
					dataUi: "SettingsCheatAvailability",
					state: {
						pending: model.blocked,
						cursor: readControlCursorSemanticFn({
							disabled: model.blocked,
							intent: cursorIntent,
						}),
					},
				})}
			>
				<span className="text-sm font-semibold text-foreground">{translate("Cheats")}</span>
				<input
					type="checkbox"
					checked={player.cheatToolsAvailable}
					className="size-5 shrink-0 accent-accent"
					disabled={model.blocked}
					onChange={(event) =>
						player.setCheatToolsAvailableFn(event.currentTarget.checked)
					}
				/>
			</label>
		</section>
	);
};
