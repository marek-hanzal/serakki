import { ChevronDown } from "lucide-react";
import { FloatingPortal } from "@floating-ui/react";

import { Button } from "~/ui/ui/Button";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";

import { useEditorSelectController } from "./useEditorSelectController";

interface EditorSelectProps<Value extends string> extends useEditorSelectController.Props<Value> {
	readonly label: string;
	readonly size?: "control" | "large";
}

/** Replaces visually inconsistent native selects with the editor's Floating UI menu. */
export const EditorSelect = <Value extends string>({
	label,
	onChangeFn,
	options,
	size = "large",
	value,
}: EditorSelectProps<Value>) => {
	const {
		open,
		selectedOption,
		floatingStyles,
		referenceRefFn,
		menuRefFn,
		getReferencePropsFn,
		getFloatingPropsFn,
		chooseFn,
	} = useEditorSelectController({
		value,
		options,
		onChangeFn,
	});

	return (
		<>
			<Button
				data-action={`choose ${label.toLowerCase()}`}
				ref={referenceRefFn}
				className="h-[var(--ak-control-min-height)] min-h-[var(--ak-control-min-height)] min-w-56 justify-between gap-3 border-control-border bg-[var(--ak-editor-background)] px-4 text-sm shadow-none data-[ui-size=large]:h-12 data-[ui-size=large]:min-h-12"
				title={label}
				{...getReferencePropsFn()}
				{...readDataUiFn({
					dataUi: "EditorSelectTrigger",
					state: {
						size,
					},
				})}
			>
				<span>{selectedOption?.label ?? value}</span>
				{selectedOption?.trailingLabel === undefined ? null : (
					<span className="ml-auto text-subtle tabular-nums">
						{selectedOption.trailingLabel}
					</span>
				)}
				<ChevronDown className="size-4 shrink-0 text-muted" />
			</Button>
			{open ? (
				<FloatingPortal>
					<div
						ref={menuRefFn}
						className="z-50 grid gap-1 rounded-xl border border-control-border bg-[var(--ak-editor-background)] p-1.5 shadow-2xl"
						data-ui="EditorSelectMenu"
						style={floatingStyles}
						{...getFloatingPropsFn()}
					>
						{options.map((option) => (
							<button
								data-action={`select ${label.toLowerCase()} ${option.value}`}
								className="flex cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm font-semibold data-[ui-selected=false]:enabled:hover:bg-surface-raised data-[ui-selected=true]:enabled:hover:bg-selection-hover disabled:cursor-not-allowed disabled:opacity-50 data-[ui-selected=false]:text-foreground data-[ui-selected=true]:bg-selection data-[ui-selected=true]:text-accent"
								disabled={option.disabled}
								key={option.value}
								onClick={() => chooseFn(option.value)}
								type="button"
								{...readDataUiFn({
									dataUi: "EditorSelectOption",
									state: {
										selected: option.value === value,
									},
								})}
							>
								<span>{option.label}</span>
								{option.trailingLabel === undefined ? null : (
									<span className="ml-auto text-subtle tabular-nums">
										{option.trailingLabel}
									</span>
								)}
							</button>
						))}
					</div>
				</FloatingPortal>
			) : null}
		</>
	);
};
