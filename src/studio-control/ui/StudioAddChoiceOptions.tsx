import type { ActionMenuOption } from "~/ui/type/ActionMenuOption";

/** Choice rows shared by the Add modal and the nested form pane. */
export const StudioAddChoiceOptions = ({
	options,
	onChooseFn,
}: {
	readonly options: readonly ActionMenuOption[];
	readonly onChooseFn: (option: ActionMenuOption) => void;
}) => (
	<div
		className="grid gap-2"
		data-ui="StudioAddChoiceOptions"
	>
		{options.map((option, index) => (
			<button
				key={option.id}
				type="button"
				data-ui="StudioAddChoiceOption"
				data-ui-id={option.id}
				data-action={`choose ${option.label.toLowerCase()}`}
				disabled={option.disabled}
				onClick={() => onChooseFn(option)}
				className="flex min-h-18 w-full cursor-pointer items-center gap-3 rounded-xl border border-line bg-surface/50 p-3 text-left text-foreground enabled:hover:border-accent/40 enabled:hover:bg-menu-hover disabled:cursor-not-allowed disabled:opacity-50"
			>
				<span className="flex size-6 shrink-0 items-center justify-center text-accent">
					{option.icon}
				</span>
				<span className="grid min-w-0 flex-1 gap-1">
					<span className="text-sm font-semibold leading-5">{option.label}</span>
					<span className="text-xs leading-5 text-muted">{option.description}</span>
				</span>
				{index < 9 ? (
					<kbd className="grid size-7 shrink-0 place-items-center rounded-lg border border-line bg-canvas/60 font-sans text-xs text-muted">
						{index + 1}
					</kbd>
				) : null}
			</button>
		))}
	</div>
);
