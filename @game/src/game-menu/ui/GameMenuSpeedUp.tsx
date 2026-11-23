import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { usePlaybackControl } from "~/game-playback/ui/usePlaybackControl";
import type { PlayableGame } from "~/playable-game/type/PlayableGame";
import { readControlCursorSemanticFn } from "~/primitive/fn/readControlCursorSemanticFn";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";

/**
 * The paused menu's temporary Speed up of its exact Game, mounted only while Cheats are on.
 * Revoking Cheats returns the Game to 1× at its installed preference binding.
 */
export const GameMenuSpeedUp = ({
	game,
	disabled,
}: {
	readonly game: PlayableGame;
	readonly disabled: boolean;
}) => {
	const { translate } = useGameTranslation();
	const model = usePlaybackControl(game);
	const blocked = disabled || model.blocked;
	return (
		<section
			className="grid gap-1"
			data-ui="GameMenuSpeedUp"
		>
			<label
				className="ak-list-row ak-list-row-interactive flex cursor-pointer items-center justify-between gap-4 px-4 py-3 data-[ui-pending=true]:cursor-progress"
				{...readDataUiFn({
					dataUi: "GameMenuSpeedUpToggle",
					state: {
						pending: model.blocked,
						cursor: readControlCursorSemanticFn({
							disabled: blocked,
							intent: model.blocked ? "progress" : undefined,
						}),
					},
				})}
			>
				<span className="grid gap-1">
					<span className="text-sm font-semibold">{translate("Speed up")}</span>
					<span className="text-sm leading-5 text-muted">
						{translate(
							"Speeds up the game without changing what actions require or how items behave.",
						)}
					</span>
				</span>
				<input
					type="checkbox"
					checked={model.speedUpGameplay}
					className="size-5 shrink-0 accent-accent"
					disabled={blocked}
					onChange={(event) => model.setSpeedUpGameplayFn(event.currentTarget.checked)}
				/>
			</label>
			{model.status.kind === "error" ? (
				<p className="px-4 text-right text-sm text-danger">
					{translate("Cheat tools update failed:")}{" "}
					{model.status.error instanceof Error
						? model.status.error.message
						: String(model.status.error)}
				</p>
			) : null}
		</section>
	);
};
