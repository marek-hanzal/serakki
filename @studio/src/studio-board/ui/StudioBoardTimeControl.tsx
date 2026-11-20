import { Clock3, Moon, Sun, Sunrise, Sunset } from "lucide-react";
import { useCallback, useMemo, useRef, useState } from "react";
import { StudioTimeInput } from "~studio/studio-control/ui/StudioTimeInput";
import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import { ActionMenu } from "~studio/studio-control/ui/ActionMenu";
import { Button } from "~/primitive/ui/Button";

interface StudioBoardTimeControlProps {
	readonly disabled: boolean;
	readonly time: GameTimeSchema.Type;
	readonly onChangeFn: (time: GameTimeSchema.Type) => void;
}

/** Edits live Board time; the runtime remains the clock and the project start is untouched. */
export const StudioBoardTimeControl = ({
	disabled,
	time,
	onChangeFn,
}: StudioBoardTimeControlProps) => {
	const shortcutFocusRef = useRef<HTMLButtonElement | undefined>(undefined);
	const [shortcutDraft, setShortcutDraftFn] = useState<{
		readonly time: GameTimeSchema.Type;
		readonly onChangeFn: StudioBoardTimeControlProps["onChangeFn"];
	}>();
	const draft = !disabled && shortcutDraft?.onChangeFn === onChangeFn ? shortcutDraft : undefined;
	const dismissShortcutsFn = useCallback(() => {
		setShortcutDraftFn(undefined);
		if (draft !== undefined) onChangeFn(draft.time);
	}, [
		draft,
		onChangeFn,
	]);
	const chooseTimeFn = useCallback(
		(next: GameTimeSchema.Type) => {
			setShortcutDraftFn(undefined);
			onChangeFn(next);
		},
		[
			onChangeFn,
		],
	);
	const options = useMemo(
		() => [
			{
				id: "dawn",
				label: "Dawn",
				description: "06:00",
				icon: <Sunrise className="size-4" />,
				disabled,
				onSelectFn: () => chooseTimeFn(360),
			},
			{
				id: "noon",
				label: "Noon",
				description: "12:00",
				icon: <Sun className="size-4" />,
				disabled,
				onSelectFn: () => chooseTimeFn(720),
			},
			{
				id: "dusk",
				label: "Dusk",
				description: "18:00",
				icon: <Sunset className="size-4" />,
				disabled,
				onSelectFn: () => chooseTimeFn(1080),
			},
			{
				id: "midnight",
				label: "Midnight",
				description: "00:00",
				icon: <Moon className="size-4" />,
				disabled,
				onSelectFn: () => chooseTimeFn(0),
			},
		],
		[
			disabled,
			chooseTimeFn,
		],
	);

	return (
		<div
			className="mr-2 flex shrink-0 items-center gap-1"
			data-ui="StudioBoardTime"
		>
			<StudioTimeInput
				time={draft?.time ?? time}
				disabled={disabled}
				title="Board time"
				dataUi="StudioBoardTimeInput"
				className="h-9 w-28 rounded-lg border border-control-border bg-[var(--ak-studio-background)] px-2 text-sm text-foreground tabular-nums outline-none disabled:cursor-not-allowed disabled:opacity-50"
				onCommitFn={(next, event) => {
					if (event.relatedTarget === shortcutFocusRef.current) {
						setShortcutDraftFn({
							time: next,
							onChangeFn,
						});
						return;
					}
					onChangeFn(next);
				}}
			/>
			<ActionMenu
				options={options}
				onDismissFn={dismissShortcutsFn}
				renderTriggerFn={(props) => (
					<Button
						{...props}
						type="button"
						data-action="choose studio board time phase"
						title="Time shortcuts"
						disabled={disabled}
						className="h-9 min-h-9 px-2"
						onMouseDown={(event) => {
							props.onMouseDown?.(event);
							const trigger = event.currentTarget;
							// A press can be cancelled. Only an actual click transfers the draft.
							if (
								event.button === 0 &&
								trigger.parentElement?.contains(trigger.ownerDocument.activeElement)
							)
								event.preventDefault();
						}}
						onClick={(event) => {
							const trigger = event.currentTarget;
							if (
								trigger.parentElement?.contains(trigger.ownerDocument.activeElement)
							) {
								shortcutFocusRef.current = trigger;
								try {
									trigger.focus();
								} finally {
									shortcutFocusRef.current = undefined;
								}
							}
							if (trigger.isConnected && !trigger.disabled) props.onClick?.(event);
						}}
					>
						<Clock3 className="size-4" />
					</Button>
				)}
			/>
		</div>
	);
};
