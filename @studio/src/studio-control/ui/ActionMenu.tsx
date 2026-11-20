import { Scrollable } from "~/primitive/ui/Scrollable";
import { ModalStyle } from "~/primitive/constant/ModalStyle";
import { FloatingPortal } from "@floating-ui/react";
import { Check } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { useActionMenuController } from "./useActionMenuController";

interface ActionMenuProps extends useActionMenuController.Props {
	readonly renderTriggerFn: (
		props: ButtonHTMLAttributes<HTMLButtonElement> & {
			readonly ref: Ref<HTMLButtonElement>;
		},
	) => ReactNode;
}

/** Anchors a dismissible action menu to the caller's button; actions own their domain behavior. */
export const ActionMenu = ({ options, onDismissFn, renderTriggerFn }: ActionMenuProps) => {
	const {
		open,
		activeId,
		floatingStyles,
		referenceRefFn,
		menuRefFn,
		getReferencePropsFn,
		getFloatingPropsFn,
		chooseFn,
		hoverOptionFn,
		keyDownFn,
		blurFn,
	} = useActionMenuController({
		options,
		onDismissFn,
	});

	return (
		<>
			{renderTriggerFn({
				...getReferencePropsFn({
					onKeyDown: keyDownFn,
					onBlur: blurFn,
				}),
				ref: referenceRefFn,
			})}
			{open ? (
				<FloatingPortal>
					<Scrollable
						ref={menuRefFn}
						className={`${ModalStyle.panel} z-50 grid w-80 max-w-[calc(100vw-1rem)] gap-1 p-1.5`}
						style={floatingStyles}
						data-ui="ActionMenu"
						{...getFloatingPropsFn()}
					>
						{options.map((option) => (
							<button
								data-action={`choose ${option.label.toLowerCase()}`}
								key={option.id}
								type="button"
								tabIndex={-1}
								disabled={option.disabled}
								className="ak-action-menu-option flex cursor-pointer items-start gap-3 rounded-lg px-3 py-2.5 text-left text-foreground data-[ui-active=true]:bg-menu-hover data-[ui-selected=true]:bg-secondary-selected data-[ui-selected=true]:text-secondary-foreground disabled:cursor-not-allowed disabled:opacity-50"
								onClick={() => chooseFn(option)}
								onMouseDown={(event) => event.preventDefault()}
								onMouseEnter={() => hoverOptionFn(option.id)}
								{...readDataUiFn({
									dataUi: "ActionMenuOption",
									state: {
										id: option.id,
										selected: option.selected,
										active: option.id === activeId,
									},
								})}
							>
								<span className="mt-0.5 flex size-5 shrink-0 items-center justify-center text-accent">
									{option.icon}
								</span>
								<span className="grid min-w-0 gap-0.5">
									<span className="text-sm font-semibold">{option.label}</span>
									<span className="text-xs leading-5 text-muted">
										{option.description}
									</span>
								</span>
								{option.selected ? (
									<Check className="ml-auto mt-0.5 size-4 shrink-0 text-accent" />
								) : null}
							</button>
						))}
					</Scrollable>
				</FloatingPortal>
			) : null}
		</>
	);
};
