import type { WindowModeSchema } from "~electron/contract/window/WindowModeSchema";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { StudioSelect } from "~/studio-control/ui/StudioSelect";
import { AppWindow, Maximize, Monitor, type LucideIcon } from "lucide-react";
import { SettingsSimpleMode } from "~/application-settings/ui/SettingsSimpleMode";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { SettingsLanguage } from "~/application-settings/ui/SettingsLanguage";
import { SettingsCursorSize } from "~/application-settings/ui/SettingsCursorSize";
import { useModelContext } from "~/application-settings/ui/useModelContext";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { readControlCursorSemanticFn } from "~/ui/fn/readControlCursorSemanticFn";
import { Option } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
const WindowModeOptions: ReadonlyArray<{
	readonly value: WindowModeSchema.Type;
	readonly label: string;
	readonly description: string;
	readonly icon: LucideIcon;
}> = [
	{
		value: "default",
		label: "Default",
		description: "Use the standard window size and position.",
		icon: Monitor,
	},
	{
		value: "bordered",
		label: "Bordered",
		description: "Fill the work area with a title bar.",
		icon: AppWindow,
	},
	{
		value: "fullscreen",
		label: "Fullscreen",
		description: "Use native fullscreen.",
		icon: Maximize,
	},
];

/** Shared game preferences rendered from the canonical settings model. */
export const SettingsGame = () => {
	const { translate } = useGameTranslation();

	const model = useModelContext();
	const tutorialSeen = Option.getOrUndefined(AsyncResult.value(model.tutorialSeen));
	const tutorialBlocked =
		model.blocked || !AsyncResult.isSuccess(model.tutorialSeen) || model.tutorialSeen.waiting;
	const cursorIntent = model.status.kind === "pending" ? "progress" : undefined;
	return (
		<section
			className="grid"
			data-ui="SettingsGame"
		>
			{model.selectWindowModeFn === undefined ? null : (
				<fieldset
					className="mx-4 mb-4 grid gap-3"
					disabled={model.blocked}
				>
					<StudioFormSectionDivider title={translate("Window")} />
					<div data-ui="SettingsWindowModeOptions">
						<StudioSelect
							label={translate("Window")}
							actionLabel="window mode"
							size="control"
							fill
							disabled={model.blocked}
							value={model.windowMode}
							onChangeFn={model.selectWindowModeFn}
							options={WindowModeOptions.map((option) => ({
								...option,
								label: translate(option.label),
								description: translate(option.description),
							}))}
						/>
					</div>
				</fieldset>
			)}
			<SettingsLanguage />
			<SettingsCursorSize />
			<label
				className="ak-list-row ak-list-row-interactive flex cursor-pointer items-center justify-between gap-4 px-4 py-3"
				{...readDataUiFn({
					dataUi: "SettingsTutorialSeen",
					state: {
						cursor: readControlCursorSemanticFn({
							disabled: tutorialBlocked,
							intent: model.tutorialSeen.waiting ? "progress" : cursorIntent,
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
					onChange={(event) => model.setTutorialSeenFn(event.currentTarget.checked)}
				/>
			</label>
			{AsyncResult.isFailure(model.tutorialSeen) ? (
				<p className="px-4 pb-3 text-xs text-danger">
					{translate("Tutorial setting could not be loaded.")}
				</p>
			) : null}
			<SettingsSimpleMode
				game={model.game}
				disabled={model.blocked}
			/>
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
					checked={model.cheatToolsAvailable}
					className="size-5 shrink-0 accent-accent"
					disabled={model.blocked}
					onChange={(event) =>
						model.setCheatToolsAvailableFn(event.currentTarget.checked)
					}
				/>
			</label>
		</section>
	);
};
