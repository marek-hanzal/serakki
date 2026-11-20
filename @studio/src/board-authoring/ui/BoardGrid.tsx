// long-file: 419 lines; one Board grid: detail and edit modes share cell geometry, slot projection and Item content; edit adds its tool rail and drag preview over the same cells.
import { compileSpaceTopologyFn } from "~/space/fn/compileSpaceTopologyFn";
import { match } from "ts-pattern";
import { useSectionShortcuts } from "~studio/studio-control/ui/useSectionShortcuts";
import { memo, useMemo } from "react";
import { readSpaceCellsFn } from "~/space/fn/readSpaceCellsFn";
import { Scrollable } from "~/primitive/ui/Scrollable";
import { createPortal } from "react-dom";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { Move, Paintbrush, Eraser, SquareMinus, SquarePlus, X } from "lucide-react";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { StudioItemThumbnail } from "~studio/authoring-form/ui/StudioItemThumbnail";
import { StudioItemSearchThumbnail } from "~studio/authoring-form/ui/StudioItemSearchThumbnail";
import { useStudioItemSearchOptions } from "~studio/authoring-form/ui/useStudioItemSearchOptions";
import { StudioSearchCombobox } from "~studio/studio-control/ui/StudioSearchCombobox";
import type { BoardGridCell } from "~studio/board-authoring/type/BoardGridCell";
import type { BoardGridPosition } from "~studio/board-authoring/type/BoardGridPosition";
import { useBoardGridEditController } from "~studio/board-authoring/ui/useBoardGridEditController";
import type { SizeSchema } from "~/item-location/schema/SizeSchema";
import type { SpaceMaskSchema } from "~/space/schema/SpaceMaskSchema";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { ButtonLink } from "~studio/studio-control/ui/ButtonLink";
import { BoardGridSlotClassName } from "~studio/board-authoring/constant/BoardGridSlotClassName";

interface BoardGridCommonProps extends SizeSchema.Type {
	readonly cells: readonly BoardGridCell[];
	readonly fit?: boolean;
	readonly mask: SpaceMaskSchema.Type;
}
interface BoardGridDetailProps extends BoardGridCommonProps {
	readonly items: ReadonlyMap<number, ItemSchema.Type>;
	readonly mode: "detail";
	readonly projectId: string;
}
interface BoardGridEditProps extends Omit<useBoardGridEditController.Props, "items"> {
	readonly fit?: boolean;
	readonly invalidCells?: ReadonlyArray<BoardGridPosition>;
	readonly mode: "edit";
}
type BoardGridProps = BoardGridDetailProps | BoardGridEditProps;
const positionKeyFn = ({ x, y }: BoardGridPosition) => `${x}:${y}`;

const BoardGridCellContent = ({
	item,
	ghost,
}: {
	readonly item: ItemSchema.Type | undefined;
	readonly ghost: boolean;
}) =>
	item === undefined ? null : (
		<span
			className="absolute inset-0 data-[ui-ghost=true]:opacity-30"
			{...readDataUiFn({
				dataUi: "StudioBoardGridItem",
				state: {
					ghost,
				},
			})}
		>
			<StudioItemThumbnail
				className="absolute inset-[11%] size-[78%] border-0 bg-transparent data-[ui-ghost=true]:opacity-30"
				materialUid={item.artwork.materialUid}
				size="sm"
			/>
		</span>
	);

const BoardGridSurface = ({
	cells,
	fit = false,
	height,
	items,
	mask,
	projectId,
	width,
	edit,
}: BoardGridCommonProps & {
	readonly items: ReadonlyMap<number, ItemSchema.Type>;
	readonly projectId?: string;
	readonly edit?: Pick<
		useBoardGridEditController.Output,
		"gridRef" | "tool" | "contextCellFn" | "pointerDownCellFn"
	> & {
		readonly dragSource?: BoardGridCell;
		readonly dragTargetKey?: string;
		readonly invalidCells?: readonly BoardGridPosition[];
	};
}) => {
	const studioEntry = useStudioEntry();
	const geometry = useMemo(
		() => ({
			width,
			height,
			mask,
			topology: compileSpaceTopologyFn({
				width,
				height,
				mask,
			}),
		}),
		[
			width,
			height,
			mask,
		],
	);
	const enabledCells = useMemo(
		() =>
			new Set(
				readSpaceCellsFn({
					geometry,
				}).map(positionKeyFn),
			),
		[
			geometry,
		],
	);
	const cellsByPosition = new Map(
		cells.map((cell) => [
			positionKeyFn(cell),
			cell,
		]),
	);
	const invalid = new Set(edit?.invalidCells?.map(positionKeyFn));
	const positions = Array.from(
		{
			length: width * height,
		},
		(_, index) => ({
			x: index % width,
			y: Math.floor(index / width),
		}),
	);
	return (
		<Scrollable
			axis={fit ? "none" : "vertical"}
			className="min-h-0 min-w-0 w-full data-[mode=edit]:h-full data-[ui-fit=true]:h-full data-[ui-fit=true]:grid data-[ui-fit=true]:place-items-center data-[ui-fit=true]:[container-type:size]"
			{...readDataUiFn({
				dataUi: "StudioBoardGrid",
				state: {
					fit,
				},
			})}
			data-mode={edit === undefined ? "detail" : "edit"}
		>
			<div
				className="grid w-full min-w-0 select-none"
				data-ui="StudioBoardGridSurface"
				ref={edit?.gridRef}
				style={{
					gridTemplateColumns: `repeat(${width}, minmax(0, 1fr))`,
					width: fit ? `min(100cqw, calc(100cqh * ${width / height}))` : undefined,
				}}
			>
				{positions.map((position) => {
					const key = positionKeyFn(position);
					const cell = cellsByPosition.get(key);
					const item = cell === undefined ? undefined : items.get(cell.itemUid);
					const enabled = enabledCells.has(key);
					const state = {
						enabled,
						alternate: (position.x + position.y) % 2 === 1,
						invalid: invalid.has(key),
						dragSource:
							edit?.dragSource?.x === position.x && edit.dragSource.y === position.y,
						dragTarget: edit?.dragTargetKey === key,
						editing: edit !== undefined,
					};
					const className = BoardGridSlotClassName;
					const content = (
						<>
							{edit !== undefined && !enabled ? (
								<X className="size-[15%] opacity-35" />
							) : null}
							<BoardGridCellContent
								item={item}
								ghost={
									!enabled || edit?.tool === "enable" || edit?.tool === "disable"
								}
							/>
						</>
					);
					const attributes = readDataUiFn({
						dataUi: "StudioBoardGridSlot",
						state,
					});
					if (edit !== undefined)
						return (
							<button
								key={key}
								type="button"
								data-action={`edit board cell ${position.x} ${position.y}`}
								data-board-grid-cell="true"
								data-x={position.x}
								data-y={position.y}
								className={`${className} touch-none cursor-crosshair hover:shadow-[inset_0_0_0_1px_var(--ak-accent)]`}
								{...attributes}
								title={
									item === undefined ? undefined : item.title || String(item.uid)
								}
								onContextMenu={(event) => edit.contextCellFn(event, cell)}
								onPointerDown={(event) =>
									edit.pointerDownCellFn(event, position, cell)
								}
							>
								{content}
							</button>
						);
					if (enabled && item !== undefined && projectId !== undefined)
						return (
							<ButtonLink
								key={key}
								data-action={`open item ${item.uid}`}
								from={studioEntry}
								className={className}
								data-item-uid={item.uid}
								{...attributes}
								params={{
									itemUid: item.uid,
									projectId,
									sectionId: "identity",
								}}
								title={item.title || String(item.uid)}
								to="./items/$itemUid/detail/$sectionId"
							>
								{content}
							</ButtonLink>
						);
					return (
						<div
							key={key}
							className={className}
							{...attributes}
						>
							{content}
						</div>
					);
				})}
			</div>
		</Scrollable>
	);
};

const MemoBoardGridSurface = memo(BoardGridSurface);

const BoardGridEdit = (props: BoardGridEditProps) => {
	const search = useStudioItemSearchOptions();
	const controller = useBoardGridEditController({
		...props,
		items: search.items,
	});
	const { tool, itemUid, selectItemFn, setToolFn, gridRef, contextCellFn, pointerDownCellFn } =
		controller;
	const tools = [
		{
			value: "move",
			shortcut: "1",
			label: "Move Items",
			icon: Move,
		},
		{
			value: "items",
			shortcut: "2",
			label: "Paint Item",
			icon: Paintbrush,
		},
		{
			value: "erase",
			shortcut: "3",
			label: "Erase Items",
			icon: Eraser,
		},
		{
			value: "disable",
			shortcut: "4",
			label: "Disable cells",
			icon: SquareMinus,
		},
		{
			value: "enable",
			shortcut: "5",
			label: "Enable cells",
			icon: SquarePlus,
		},
	] as const;
	useSectionShortcuts({
		options: tools,
		onSelectFn: (option) => {
			const editor = gridRef.current;
			if (
				editor === null ||
				!editor.isConnected ||
				editor.closest("fieldset[disabled], [inert], [hidden]") !== null
			)
				return;
			setToolFn(option.value);
		},
	});
	const drag = controller.dragVisual;
	const draggedItem = drag === undefined ? undefined : search.items.get(drag.source.itemUid);
	const dragSource = drag?.source;
	const dragTargetKey = drag?.targetKey;
	// The grid consumes cell semantics; pointer pixels belong only to the portal preview.
	const edit = useMemo(
		() => ({
			gridRef,
			dragSource,
			dragTargetKey,
			tool,
			contextCellFn,
			pointerDownCellFn,
			invalidCells: props.invalidCells,
		}),
		[
			gridRef,
			dragSource,
			dragTargetKey,
			tool,
			contextCellFn,
			pointerDownCellFn,
			props.invalidCells,
		],
	);
	return (
		<div
			className="grid h-full min-h-0 w-full min-w-0 grid-cols-[minmax(0,1fr)_18rem] items-stretch gap-4"
			data-ui="StudioBoardEditor"
		>
			<MemoBoardGridSurface
				fit={props.fit}
				cells={props.cells}
				width={props.width}
				height={props.height}
				mask={props.mask}
				items={search.items}
				edit={edit}
			/>
			<aside
				className="grid max-h-full min-w-0 self-start gap-4 overflow-y-auto"
				data-ui="StudioBoardTools"
			>
				<div className="grid gap-2">
					{tools.map((option) => (
						<button
							key={option.value}
							type="button"
							data-action={`select board tool ${option.value}`}
							className="flex min-h-[var(--ak-control-min-height)] cursor-pointer items-center gap-3 rounded-lg border border-line bg-surface px-3 py-2 text-left text-sm data-[ui-selected=true]:border-accent data-[ui-selected=true]:bg-selection"
							{...readDataUiFn({
								dataUi: "StudioBoardTool",
								state: {
									selected: tool === option.value,
								},
							})}
							onClick={() => setToolFn(option.value)}
						>
							<option.icon className="size-4" />
							{option.label}
							<kbd className="ml-auto shrink-0 font-sans text-xs font-medium text-muted">
								{option.shortcut}
							</kbd>
						</button>
					))}
				</div>
				<StudioSearchCombobox
					label="Item brush"
					placeholder="Choose an Item…"
					emptyLabel="No matching Items."
					emptyDescription="Create or configure an Item in Game → Items, then return here to choose it."
					options={search.options}
					searchFn={search.searchFn}
					value={itemUid ?? 0}
					displaySelectedLabel
					onChangeFn={selectItemFn}
					renderPreviewFn={(option) => (
						<StudioItemSearchThumbnail item={search.items.get(option.id)} />
					)}
				/>
				<p className="text-xs text-muted">Items on disabled cells are removed on Save.</p>
			</aside>
			{drag === undefined || draggedItem === undefined
				? null
				: createPortal(
						<div
							className="pointer-events-none fixed top-0 left-0 z-[90] grid [container-type:inline-size] place-items-center rounded-lg border border-accent bg-surface-raised/95 shadow-2xl"
							data-ui="StudioBoardGridDragPreview"
							style={{
								transform: `translate3d(${drag.clientX + 12}px, ${drag.clientY + 12}px, 0)`,
								width: drag.cellSize,
								height: drag.cellSize,
							}}
						>
							<BoardGridCellContent
								item={draggedItem}
								ghost={false}
							/>
						</div>,
						document.body,
					)}
		</div>
	);
};

/** One authored surface shares Item brushes, mask painting and read-only shape projection. */
export const BoardGrid = (props: BoardGridProps) =>
	match(props)
		.with(
			{
				mode: "detail",
			},
			(props) => <BoardGridSurface {...props} />,
		)
		.with(
			{
				mode: "edit",
			},
			(props) => <BoardGridEdit {...props} />,
		)
		.exhaustive();
