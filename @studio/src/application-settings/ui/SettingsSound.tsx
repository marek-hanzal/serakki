import { RangeControl } from "~/primitive/ui/RangeControl";
import { useModelContext } from "~studio/application-settings/ui/useModelContext";
/** Shared sound preferences rendered from the canonical settings model. */
export const SettingsSound = () => {
	const model = useModelContext();
	return (
		<fieldset
			className="grid gap-3"
			data-ui="SettingsSound"
			disabled={model.blocked}
		>
			<RangeControl
				data-action="set master volume"
				dataUi="SoundLevelControl"
				dataUiLabel="Master"
				min={0}
				max={100}
				label="Master"
				value={model.sound.master}
				onChangeFn={(volume) => model.setSoundVolumeFn("master", volume)}
			/>
			<RangeControl
				data-action="set music volume"
				dataUi="SoundLevelControl"
				dataUiLabel="Music"
				min={0}
				max={100}
				label="Music"
				value={model.sound.music}
				onChangeFn={(volume) => model.setSoundVolumeFn("music", volume)}
			/>
			<RangeControl
				data-action="set sound effects volume"
				dataUi="SoundLevelControl"
				dataUiLabel="Sound effects"
				min={0}
				max={100}
				label="Sound effects"
				value={model.sound.sfx}
				onChangeFn={(volume) => model.setSoundVolumeFn("sfx", volume)}
			/>
		</fieldset>
	);
};
