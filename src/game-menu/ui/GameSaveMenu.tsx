import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { match, P } from "ts-pattern";
import { FloatingPortal } from "@floating-ui/react";
import { DateTime } from "luxon";
import { ChevronDown } from "lucide-react";
import type { Game } from "~/installed-game/type/Game";
import { Button } from "~/ui/ui/Button";
import { useGameSaveMenuController } from "./useGameSaveMenuController";
import { useGameSaveSlots } from "./useGameSaveSlots";

const slots = [
	{
		slot: "manual",
		label: "Manual",
	},
	{
		slot: "current",
		label: "Current autosave",
	},
	{
		slot: "5-min",
		label: "5-minute checkpoint",
	},
	{
		slot: "30-min",
		label: "30-minute checkpoint",
	},
	{
		slot: "4-hour",
		label: "4-hour checkpoint",
	},
] as const;

interface GameSaveMenuProps extends useGameSaveMenuController.Props {
	readonly game: Game;
	readonly pending: boolean;
}

/** The installed game's save picker reads fresh slot timestamps each time it opens. */
export const GameSaveMenu = ({ game, disabled, pending, onLoadFn }: GameSaveMenuProps) => {
	const { translate } = useGameTranslation();

	const controller = useGameSaveMenuController({
		disabled,
		onLoadFn,
	});
	return (
		<>
			<Button
				data-action="open save slots"
				ref={controller.referenceRefFn}
				className="w-full gap-2 shadow-none"
				disabled={disabled}
				cursorIntent={pending ? "wait" : undefined}
				{...controller.getReferencePropsFn()}
			>
				{translate("Load")} <ChevronDown className="size-4" />
			</Button>
			{controller.open ? (
				<FloatingPortal root={controller.portalRoot}>
					<div
						ref={controller.menuRefFn}
						style={controller.floatingStyles}
						className="z-[100] w-80 max-h-[80vh] overflow-y-auto rounded-xl border border-line-strong bg-modal p-2 text-foreground shadow-2xl"
						data-ui="GameSaveMenu"
						{...controller.getFloatingPropsFn()}
					>
						<GameSaveSlots
							game={game}
							disabled={disabled}
							pending={pending}
							onLoadFn={controller.loadFn}
						/>
					</div>
				</FloatingPortal>
			) : null}
		</>
	);
};

/** Each open picker owns its read; closing or replacing Game retires pending work. */
const GameSaveSlots = ({ game, disabled, pending, onLoadFn }: GameSaveMenuProps) => {
	const { translate, language } = useGameTranslation();

	const {
		saves,
		error,
		pending: checking,
	} = useGameSaveSlots({
		game,
	});
	return (
		<>
			{slots.map(({ slot, label }) => {
				const savedAt = saves?.find((save) => save.slot === slot)?.savedAt;
				return (
					<Button
						data-action={`load ${slot} save`}
						key={slot}
						className="h-auto w-full flex-col items-start gap-1 px-3 py-2 text-left shadow-none"
						disabled={disabled || savedAt == null}
						cursorIntent={pending || checking ? "wait" : undefined}
						onClick={() => onLoadFn(slot)}
					>
						<span>
							{translate(label)}
							{slot === "manual" ? " · F9" : ""}
						</span>
						<span className="text-xs text-muted">
							{match({
								savedAt,
								error,
								saves,
							})
								.with(
									{
										savedAt: P.number,
									},
									({ savedAt }) =>
										DateTime.fromMillis(savedAt).toRelative({
											locale: language,
											style: "short",
										}),
								)
								.with(
									{
										error: P.nonNullable,
									},
									() => translate("Could not check availability"),
								)
								.with(
									{
										saves: undefined,
									},
									() => translate("Checking…"),
								)
								.otherwise(() => translate("Not available"))}
						</span>
					</Button>
				);
			})}
			{error !== undefined ? <p className="px-3 pt-2 text-xs text-danger">{error}</p> : null}
		</>
	);
};
