import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { useModelContext } from "~studio/application-settings/ui/useModelContext";
import { readDataUiFn } from "~studio/ui/fn/readDataUiFn";
import { readControlCursorSemanticFn } from "~studio/ui/fn/readControlCursorSemanticFn";

const controls = [
	{
		setting: "shadows",
		title: "Shadows",
	},
	{
		setting: "advancedMaterials",
		title: "Advanced materials",
	},
] as const;

/** Both Settings hosts bind the same accepted global rendering choices. */
export const SettingsGraphics = () => {
	const { translate } = useGameTranslation();
	const model = useModelContext();
	return (
		<section
			className="grid"
			data-ui="SettingsGraphics"
		>
			{controls.map(({ setting, title }) => (
				<label
					key={setting}
					className="ak-list-row ak-list-row-interactive flex cursor-pointer items-center justify-between gap-4 px-4 py-3"
					{...readDataUiFn({
						dataUi: "SettingsGraphicsControl",
						state: {
							cursor: readControlCursorSemanticFn({
								disabled: model.blocked,
								intent: model.status.kind === "pending" ? "progress" : undefined,
							}),
						},
					})}
				>
					<span className="text-sm font-semibold text-foreground">
						{translate(title)}
					</span>
					<input
						type="checkbox"
						data-action={`toggle ${title.toLowerCase()}`}
						checked={model.graphics[setting]}
						className="size-5 shrink-0 accent-accent"
						disabled={model.blocked}
						onChange={(event) =>
							model.setGraphicsSettingFn(setting, event.currentTarget.checked)
						}
					/>
				</label>
			))}
		</section>
	);
};
