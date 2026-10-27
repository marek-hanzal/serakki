import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { useSettingsSimpleModeController } from "~/application-settings/ui/useSettingsSimpleModeController";

import type { PlayableGame } from "~/playable-game/type/PlayableGame";
import { useModelContext } from "~/application-settings/ui/useModelContext";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { Option } from "effect";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { readControlCursorSemanticFn } from "~/ui/fn/readControlCursorSemanticFn";

interface SettingsSimpleModeProps {
	readonly game?: PlayableGame;
	readonly disabled: boolean;
}

const CurrentGameSimpleMode = (props: useSettingsSimpleModeController.Props) => {
	const model = useSettingsSimpleModeController(props);
	return (
		<SimpleModeControl
			title="Simple mode"
			enabled={model.enabled}
			blocked={model.blocked}
			pending={model.pending}
			failed={model.failed}
			setEnabledFn={model.setEnabledFn}
		/>
	);
};

export const SettingsSimpleMode = ({ game, disabled }: SettingsSimpleModeProps) => {
	const model = useModelContext();
	const preference = model.simpleModePreference;
	if (
		AsyncResult.isFailure(preference) &&
		!preference.waiting &&
		Option.isNone(readExactCauseFailureFn(preference.cause))
	)
		throw preference.cause;
	return (
		<>
			{game === undefined ? null : (
				<CurrentGameSimpleMode
					game={game}
					disabled={disabled}
				/>
			)}
			<SimpleModeControl
				title={game === undefined ? "Simple mode" : "Simple mode for new games"}
				enabled={AsyncResult.isSuccess(preference) && preference.value}
				blocked={disabled || !AsyncResult.isSuccess(preference) || preference.waiting}
				pending={preference.waiting || model.status.kind === "pending"}
				failed={AsyncResult.isFailure(preference)}
				setEnabledFn={model.setSimpleModePreferenceFn}
			/>
		</>
	);
};

const SimpleModeControl = (
	model: useSettingsSimpleModeController.Output & {
		readonly title: "Simple mode" | "Simple mode for new games";
	},
) => {
	const { translate } = useGameTranslation();
	return (
		<div data-ui="SettingsSimpleMode">
			<label
				className="ak-list-row ak-list-row-interactive flex cursor-pointer items-center justify-between gap-4 px-4 py-3"
				{...readDataUiFn({
					dataUi: "SettingsSimpleModeControl",
					state: {
						cursor: readControlCursorSemanticFn({
							disabled: model.blocked,
							intent: model.pending ? "progress" : undefined,
						}),
					},
				})}
			>
				<span className="text-sm font-semibold text-foreground">
					{translate(model.title)}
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
