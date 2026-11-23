import { Scrollable } from "~/primitive/ui/Scrollable";
import { ArrowLeft, ArrowRight, Clock3, History, Save, LoaderCircle } from "lucide-react";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import type { GameSaveSlotSchema } from "~/game-persistence/schema/GameSaveSlotSchema";
import type { Game } from "~/installed-game/type/Game";
import { useGameSaveSlots } from "~/game-menu/ui/useGameSaveSlots";
import { artworkCardClassName } from "~/primitive/constant/artworkCardClassName";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { ArtworkCardContent } from "~/primitive/ui/ArtworkCardContent";
import { Button } from "~/primitive/ui/Button";
import { LinkButton } from "~/primitive/ui/LinkButton";
import { GameMenuPanel } from "~/game-menu/ui/GameMenuPanel";

const slots = [
	{
		slot: "manual",
		label: "Manual",
		Icon: Save,
	},
	{
		slot: "current",
		label: "Current autosave",
		Icon: Clock3,
	},
	{
		slot: "5-min",
		label: "5-minute checkpoint",
		Icon: History,
	},
	{
		slot: "30-min",
		label: "30-minute checkpoint",
		Icon: History,
	},
	{
		slot: "4-hour",
		label: "4-hour checkpoint",
		Icon: History,
	},
] as const;

interface GameSaveMenuProps {
	readonly game: Game;
	readonly status: string | null;
	readonly disabled: boolean;
	readonly loadingSlot?: GameSaveSlotSchema.Type;
	readonly onLoadFn: (slot: GameSaveSlotSchema.Type) => void;
	readonly onCloseFn: () => void;
}

/** Save age is elapsed time; Intl owns localized wording rather than calendar arithmetic. */
const readSaveAgeFn = (savedAt: number, now: number) => {
	const elapsed = (savedAt - now) / 1_000;
	const units = [
		[
			"year",
			365 * 24 * 60 * 60,
		],
		[
			"month",
			30 * 24 * 60 * 60,
		],
		[
			"day",
			24 * 60 * 60,
		],
		[
			"hour",
			60 * 60,
		],
		[
			"minute",
			60,
		],
		[
			"second",
			1,
		],
	] as const;
	const [unit, seconds] = units.find(([, seconds]) => Math.abs(elapsed) >= seconds) ?? units[5];
	return {
		unit,
		value: Math.trunc(elapsed / seconds),
	};
};

/** A dedicated paused-menu view; each mount owns one fresh, cancellable slot read. */
export const GameSaveMenu = ({
	game,
	status,
	disabled,
	loadingSlot,
	onLoadFn,
	onCloseFn,
}: GameSaveMenuProps) => {
	const { translate, language } = useGameTranslation();
	const { saves, readAtMs, failed, pending, refreshFn } = useGameSaveSlots({
		game,
	});
	const empty = saves !== undefined && !saves.some((save) => save.savedAt !== null);
	const dateFormatter = new Intl.DateTimeFormat(language, {
		year: "numeric",
		month: "short",
		day: "numeric",
		hour: "numeric",
		minute: "2-digit",
	});
	const ageFormatter = new Intl.RelativeTimeFormat(language, {
		style: "short",
	});
	return (
		<GameMenuPanel
			dataUi="GameSaveMenu"
			disabled={disabled}
			onCloseFn={onCloseFn}
			className="flex max-w-3xl flex-col"
			saveShortcuts="pass"
		>
			<header className="shrink-0 border-b border-line px-6 py-5">
				<h2 className="min-w-0 text-2xl font-semibold">{translate("Load game")}</h2>
			</header>
			<Scrollable className="min-h-0 px-6 py-5">
				{failed ? (
					<div
						className="mb-5 flex items-center justify-between gap-5 rounded-xl bg-danger/10 px-4 py-3 text-sm"
						data-ui="GameSaveReadFailure"
					>
						<p>
							{translate(
								"Could not check saved games. Your current game is still open.",
							)}
						</p>
						<Button
							data-action="retry save slots"
							disabled={disabled}
							className="shrink-0 shadow-none"
							onClick={refreshFn}
						>
							{translate("Try again")}
						</Button>
					</div>
				) : null}
				{empty ? (
					<p className="mb-5 text-sm text-muted">
						{translate(
							"No saved games yet. Return to the game and use Save to create one.",
						)}
					</p>
				) : null}
				<div
					className="grid grid-cols-3 gap-4"
					data-ui="GameSaveSlots"
					data-ui-cursor-scope={pending ? "wait" : undefined}
				>
					{slots.map(({ slot, label, Icon }) => {
						const savedAt = saves?.find((save) => save.slot === slot)?.savedAt;
						const available = savedAt != null;
						const saved = available ? new Date(savedAt) : undefined;
						const age =
							available && readAtMs !== undefined
								? readSaveAgeFn(savedAt, readAtMs)
								: undefined;
						return (
							<Button
								key={slot}
								data-action={`load ${slot} save`}
								className={`${artworkCardClassName} grid grid-rows-[minmax(6rem,1fr)_auto_auto] items-stretch justify-stretch p-0 text-left font-normal shadow-none transition-[background-color,border-color,translate] duration-150 enabled:hover:-translate-y-0.5 enabled:hover:border-accent disabled:opacity-50`}
								disabled={!available || pending || disabled}
								cursorIntent={pending ? "wait" : undefined}
								onClick={() => onLoadFn(slot)}
								{...readDataUiFn({
									dataUi: "GameSaveSlot",
									state: {
										available,
										slot,
									},
								})}
							>
								<ArtworkCardContent
									artworkClassName="min-h-24 py-3"
									artwork={
										<Icon
											className="size-12 text-subtle group-data-[ui-available=true]:text-accent"
											strokeWidth={1.5}
										/>
									}
									label={translate(label)}
									description={
										age === undefined
											? translate(pending ? "Checking…" : "Not available")
											: ageFormatter.format(age.value, age.unit)
									}
									details={
										slot === "manual" ? (
											<span className="shrink-0 text-xs text-subtle">
												F9
											</span>
										) : undefined
									}
								/>
								<div className="border-t border-line/60 px-3 py-3">
									{saved === undefined ? (
										<span className="text-xs text-subtle">—</span>
									) : (
										<time
											className="block text-xs text-muted"
											dateTime={saved.toISOString()}
										>
											{dateFormatter.format(saved)}
										</time>
									)}
									<span className="mt-2 flex items-center justify-between text-sm font-semibold text-muted group-data-[ui-available=true]:text-accent">
										{translate("Load this save")}
										{loadingSlot === slot ? (
											<LoaderCircle className="size-4 animate-spin" />
										) : (
											<ArrowRight className="size-4" />
										)}
									</span>
								</div>
							</Button>
						);
					})}
				</div>
			</Scrollable>
			<footer
				className="flex h-16 shrink-0 items-center gap-4 border-t border-line px-[var(--ak-panel-padding)] py-3"
				data-ui="GameSaveFooter"
			>
				<LinkButton
					data-action="return to game menu"
					disabled={disabled}
					className="inline-flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted no-underline hover:bg-accent/10 hover:text-accent hover:no-underline"
					onClick={onCloseFn}
				>
					<ArrowLeft className="size-4" />
					{translate("Back to menu")}
				</LinkButton>
				<div
					className="min-w-0 flex-1 text-right text-sm text-muted"
					data-ui="GameSaveStatus"
				>
					{status}
				</div>
			</footer>
		</GameMenuPanel>
	);
};
