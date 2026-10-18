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
import { useMemo, useState } from "react";
import { Cause, Effect, Exit, Option } from "effect";
import { useAtomValue } from "@effect/atom-react";
import * as Atom from "effect/reactivity/Atom";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import type { Game } from "~/installed-game/type/Game";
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
	const [requestedOpen, setOpenFn] = useState(false);
	const open = requestedOpen && !disabled;
	if (requestedOpen && !open) setOpenFn(false);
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
	return (
		<>
			<Button
				data-action="open save slots"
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
	const lookupAtom = useMemo(
		() =>
			RendererCommandRuntime.atom(
				Effect.gen(function* () {
					// Publish pending before a synchronous storage failure can retire the mounted picker.
					yield* Effect.yieldNow;
					const exit = yield* Effect.exit(game.listSavesFx);
					// Retired reads cannot reach this continuation, even when storage defers interruption.
					if (
						Exit.isFailure(exit) &&
						Option.isNone(readExactCauseFailureFn(exit.cause)) &&
						!Cause.hasInterruptsOnly(exit.cause)
					)
						game.failStopFn("ui", exit.cause);
					return yield* exit;
				}),
			).pipe(Atom.setIdleTTL(0)),
		[
			game,
		],
	);
	const lookup = useAtomValue(lookupAtom);
	const saves = AsyncResult.isSuccess(lookup) && !lookup.waiting ? lookup.value : undefined;
	let error: string | undefined;
	if (AsyncResult.isFailure(lookup) && !lookup.waiting) {
		const failure = readExactCauseFailureFn(lookup.cause);
		if (Option.isNone(failure)) throw lookup.cause;
		error = failure.value instanceof Error ? failure.value.message : String(failure.value);
	}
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
