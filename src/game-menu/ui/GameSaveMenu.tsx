import { match, P } from "ts-pattern";
import {
	autoUpdate,
	flip,
	FloatingPortal,
	offset,
	shift,
	useClick,
	useDismiss,
	useFloating,
	useInteractions,
} from "@floating-ui/react";
import { DateTime } from "luxon";
import { ChevronDown } from "lucide-react";
import { useEffect, useState } from "react";
import { Cause, Exit, Option } from "effect";

import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { Game } from "~/installed-game/type/Game";
import type { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import type { GameSaveSlotSchema } from "~/game-persistence/schema/GameSaveSlotSchema";
import { Button } from "~/ui/ui/Button";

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

/** The installed game's save picker reads fresh slot timestamps each time it opens. */
export const GameSaveMenu = ({
	game,
	disabled,
	onLoadFn,
}: {
	readonly game: Game;
	readonly disabled: boolean;
	readonly onLoadFn: (slot: GameSaveSlotSchema.Type) => void;
}) => {
	const [open, setOpenFn] = useState(false);
	const { context, floatingStyles, refs } = useFloating({
		open,
		onOpenChange: setOpenFn,
		placement: "right-start",
		middleware: [
			offset(8),
			flip(),
			shift({
				padding: 12,
			}),
		],
		whileElementsMounted: autoUpdate,
	});
	const { getReferenceProps: getReferencePropsFn, getFloatingProps: getFloatingPropsFn } =
		useInteractions([
			useClick(context, {
				enabled: !disabled,
			}),
			useDismiss(context),
		]);
	useEffect(() => {
		if (disabled) setOpenFn(false);
	}, [
		disabled,
	]);
	return (
		<>
			<Button
				ref={refs.setReference}
				className="w-full gap-2 shadow-none"
				disabled={disabled}
				{...getReferencePropsFn()}
			>
				Load <ChevronDown className="size-4" />
			</Button>
			{open ? (
				<FloatingPortal>
					<div
						ref={refs.setFloating}
						style={floatingStyles}
						className="z-[100] w-80 max-h-[80vh] overflow-y-auto rounded-xl border border-line-strong bg-modal p-2 text-foreground shadow-2xl"
						data-ui="GameSaveMenu"
						{...getFloatingPropsFn()}
					>
						<GameSaveSlots
							game={game}
							disabled={disabled}
							onLoadFn={(slot) => {
								setOpenFn(false);
								onLoadFn(slot);
							}}
						/>
					</div>
				</FloatingPortal>
			) : null}
		</>
	);
};

/** Each open picker owns its read; closing or replacing Game retires pending work. */
const GameSaveSlots = ({
	game,
	disabled,
	onLoadFn,
}: {
	readonly game: Game;
	readonly disabled: boolean;
	readonly onLoadFn: (slot: GameSaveSlotSchema.Type) => void;
}) => {
	const [lookup, setLookupFn] = useState<{
		readonly game: Game;
		readonly exit: Exit.Exit<readonly GameSaveStorage.Slot[], unknown>;
	}>();
	useEffect(() => {
		const controller = new AbortController();
		void RendererRuntime.runPromiseExit(game.listSavesFx, {
			signal: controller.signal,
		}).then((exit) => {
			if (controller.signal.aborted) return;
			if (
				Exit.isFailure(exit) &&
				Option.isNone(readExactCauseFailureFn(exit.cause)) &&
				!Cause.hasInterruptsOnly(exit.cause)
			)
				game.failStopFn("ui", exit.cause);
			setLookupFn({
				game,
				exit,
			});
		});
		return () => controller.abort();
	}, [
		game,
	]);
	const exit = lookup?.game === game ? lookup.exit : undefined;
	const saves = exit !== undefined && Exit.isSuccess(exit) ? exit.value : undefined;
	let error: string | undefined;
	if (exit !== undefined && Exit.isFailure(exit)) {
		const failure = readExactCauseFailureFn(exit.cause);
		if (Option.isNone(failure)) throw exit.cause;
		error = failure.value instanceof Error ? failure.value.message : String(failure.value);
	}
	return (
		<>
			{slots.map(({ slot, label }) => {
				const savedAt = saves?.find((save) => save.slot === slot)?.savedAt;
				return (
					<Button
						key={slot}
						className="h-auto w-full flex-col items-start gap-1 px-3 py-2 text-left shadow-none"
						disabled={disabled || savedAt == null}
						onClick={() => onLoadFn(slot)}
					>
						<span>
							{label}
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
											locale: "en",
											style: "short",
										}),
								)
								.with(
									{
										error: P.nonNullable,
									},
									() => "Could not check availability",
								)
								.with(
									{
										saves: undefined,
									},
									() => "Checking…",
								)
								.otherwise(() => "Not available")}
						</span>
					</Button>
				);
			})}
			{error !== undefined ? <p className="px-3 pt-2 text-xs text-danger">{error}</p> : null}
		</>
	);
};
