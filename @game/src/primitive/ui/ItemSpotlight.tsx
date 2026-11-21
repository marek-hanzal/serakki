import { match, P } from "ts-pattern";
import { createPortal } from "react-dom";
import { Scrollable } from "~/primitive/ui/Scrollable";
import { ModalStyle } from "~/primitive/constant/ModalStyle";
import { useMemo, type ReactNode } from "react";

import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { SearchInput } from "~/primitive/ui/SearchInput";
import { useItemSpotlightController } from "~/primitive/ui/useItemSpotlightController";

const backdropPositionClassName = {
	owner: "absolute",
	viewport: "fixed",
} as const;

interface ItemSpotlightProps extends useItemSpotlightController.Props {
	readonly dataUi: string;
	readonly emptyMessage: string;
	readonly footer?: ReactNode;
	readonly placement: keyof typeof backdropPositionClassName;
	readonly placeholder?: string;
	readonly pending?: boolean;
}

/** Presents one shared searchable item chooser inside its owning overlay boundary. */
export const ItemSpotlight = (props: ItemSpotlightProps) => {
	const controller = useItemSpotlightController(props);
	const resultOptions = useMemo(
		() =>
			controller.results.length === 0 ? (
				<p
					hidden={controller.searchPending}
					className="px-3 py-6 text-center text-sm text-muted"
				>
					{props.emptyMessage}
				</p>
			) : (
				(controller.virtualized
					? controller.virtualRows
					: controller.results.map((_, index) => ({
							index,
						}))
				).map((row) => {
					const index = row.index;
					const option = controller.results[index];
					if (option === undefined) return null;
					return (
						<button
							data-action={`select item ${option.itemUid}`}
							ref={controller.virtualized ? controller.measureRowFn : undefined}
							data-index={index}
							style={match(row)
								.with(
									{
										start: P.select(P.number),
									},
									(start) => ({
										transform: `translateY(${start}px)`,
									}),
								)
								.otherwise(() => undefined)}
							className="ak-spotlight-option group/spotlight grid w-full data-[ui-virtual=true]:absolute data-[ui-virtual=true]:top-0 data-[ui-virtual=true]:left-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-lg border border-transparent bg-transparent px-3 py-2 text-left text-foreground transition-[background-color,border-color,box-shadow,color,opacity] duration-[var(--ak-list-row-transition-duration)] ease-[var(--ak-list-row-transition-easing)] data-[ui-selected=true]:border-accent-contrast/42 data-[ui-selected=true]:bg-accent data-[ui-selected=true]:text-accent-contrast disabled:cursor-not-allowed disabled:opacity-60"
							data-item-uid={option.itemUid}
							disabled={option.disabled || controller.searchPending}
							key={option.itemUid}
							onClick={() =>
								controller.selectItemFn({
									index,
									itemUid: option.itemUid,
								})
							}
							onMouseEnter={() => controller.setSelectedIndexFn(index)}
							type="button"
							{...readDataUiFn({
								dataUi: "ItemSpotlightOption",
								state: {
									selected: index === controller.selectedIndex,
									virtual: controller.virtualized,
								},
							})}
						>
							{option.artwork}
							<span className="min-w-0">
								<span className="block truncate text-sm font-semibold">
									{option.label}
								</span>
								{option.secondary === undefined ? null : (
									<span className="block truncate text-xs text-muted group-data-[ui-selected=true]/spotlight:text-accent-contrast/78">
										{option.secondary}
									</span>
								)}
								{option.disabledReason === undefined ? null : (
									<span
										className="block truncate text-xs font-semibold text-danger"
										data-ui="ItemSpotlightOptionDisabledReason"
									>
										{option.disabledReason}
									</span>
								)}
							</span>
						</button>
					);
				})
			),
		[
			controller.results,
			controller.virtualized,
			controller.virtualRows,
			controller.measureRowFn,
			controller.searchPending,
			controller.selectedIndex,
			controller.selectItemFn,
			controller.setSelectedIndexFn,
			props.emptyMessage,
		],
	);

	const content = (
		<div
			className={`${backdropPositionClassName[props.placement]} inset-0 z-[80] grid cursor-default place-items-start overflow-hidden ${ModalStyle.backdrop} p-[var(--ak-viewport-padding)] pt-[12vh] text-overlay-foreground`}
			data-ui={`${props.dataUi}Backdrop`}
			data-ui-cursor="back"
			data-ui-cursor-scope={props.pending || controller.searchPending ? "wait" : undefined}
			onPointerDown={(event) => {
				if (event.currentTarget === event.target) {
					// This pointer's native focus default must not undo the opener restoration.
					event.preventDefault();
					props.onCloseFn();
				}
			}}
		>
			<div
				className={`${ModalStyle.panel} mx-auto grid w-[57rem] max-w-full gap-3 p-4`}
				data-ui={props.dataUi}
				ref={controller.pickerRef}
				onKeyDown={controller.onKeyDownFn}
			>
				<SearchInput
					className="w-full rounded-lg border border-line-strong bg-surface px-4 py-3 text-base text-foreground outline-none"
					placeholder={props.placeholder ?? "Search item title or ID…"}
					ref={controller.inputRef}
					value={controller.query}
					onValueChangeFn={controller.updateQueryFn}
					onKeyDown={(event) => {
						const resultCount = controller.results.length;
						match(event.key)
							.with("ArrowDown", () => {
								event.preventDefault();
								controller.navigateSelectionFn(
									resultCount === 0
										? 0
										: (controller.selectedIndex + 1) % resultCount,
								);
							})
							.with("ArrowUp", () => {
								event.preventDefault();
								controller.navigateSelectionFn(
									resultCount === 0
										? 0
										: (controller.selectedIndex - 1 + resultCount) %
												resultCount,
								);
							})
							.with("Enter", () => {
								event.preventDefault();
								controller.requestSelectedFn();
							})
							.otherwise(() => undefined);
					}}
				/>
				<Scrollable
					className="grid max-h-[26rem] gap-1 data-[ui-virtual=true]:block"
					style={
						controller.virtualized
							? {
									height: Math.min(416, controller.resultsHeight),
								}
							: undefined
					}
					data-ui-virtual={controller.virtualized}
					data-ui={`${props.dataUi}Results`}
					ref={controller.resultsRef}
				>
					{controller.virtualized ? (
						<div
							className="relative w-full"
							style={{
								height: controller.resultsHeight,
							}}
						>
							{resultOptions}
						</div>
					) : (
						resultOptions
					)}
				</Scrollable>
				{props.footer}
			</div>
		</div>
	);
	return props.placement === "viewport" ? createPortal(content, document.body) : content;
};
