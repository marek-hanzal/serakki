import { Scrollable } from "~/ui/ui/Scrollable";
import { createPortal } from "react-dom";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { Plus } from "lucide-react";
import { type ReactNode, useMemo } from "react";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { StudioItemThumbnail } from "~/authoring-form/ui/StudioItemThumbnail";
import { useStudioItemSearchOptions } from "~/authoring-form/ui/useStudioItemSearchOptions";
import { BoardItemPicker } from "~/board-authoring/ui/BoardItemPicker";
import type { BoardGridCell } from "~/board-authoring/type/BoardGridCell";
import type { BoardGridPosition } from "~/board-authoring/type/BoardGridPosition";
import { useBoardGridEditController } from "~/board-authoring/ui/useBoardGridEditController";
import type { SizeSchema } from "~/item-location/schema/SizeSchema";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { ButtonLink } from "~/ui/ui/ButtonLink";

interface BoardGridCommonProps extends SizeSchema.Type {
	readonly cells: readonly BoardGridCell[];
}

interface BoardGridDetailProps extends BoardGridCommonProps {
	readonly items: ReadonlyMap<string, ItemSchema.Type>;
	readonly mode: "detail";
	readonly projectId: string;
}

interface BoardGridEditProps extends useBoardGridEditController.Props {
	readonly invalidCells?: ReadonlyArray<BoardGridPosition>;
	readonly mode: "edit";
}

type BoardGridProps = BoardGridDetailProps | BoardGridEditProps;

const positionKeyFn = ({ x, y }: BoardGridPosition) => `${x}:${y}`;

const BoardGridCellContent = ({
	empty,
	materialUids,
}: {
	readonly empty?: ReactNode;
	readonly materialUids: ItemSchema.Type["artwork"]["default"] | undefined;
}) => (
	<>
		{materialUids === undefined ? (
			empty
		) : (
			<StudioItemThumbnail
				className="absolute inset-[11%] size-[78%] border-0 bg-transparent"
				materialUids={materialUids}
				size="sm"
			/>
		)}
	</>
);

const BoardGridSlot = ({
	cell,
	isDragSource,
	isDragTarget,
	invalid,
	item,
	clickCellFn,
	contextCellFn,
	keyDownCellFn,
	pointerDownCellFn,
	position,
}: {
	readonly cell: BoardGridCell | undefined;
	readonly isDragSource: boolean;
	readonly isDragTarget: boolean;
	readonly invalid: boolean;
	readonly item: ItemSchema.Type | undefined;
	readonly position: BoardGridPosition;
} & Pick<
	useBoardGridEditController.Output,
	"clickCellFn" | "contextCellFn" | "keyDownCellFn" | "pointerDownCellFn"
>) => (
	<button
		data-action={`open board cell ${position.x} ${position.y}`}
		className="relative grid aspect-square w-full min-w-0 min-h-0 [container-type:inline-size] place-items-center rounded-none border-0 bg-[var(--ak-tile-grid-slot-surface-a)]/92 p-0 text-subtle outline-1 -outline-offset-[0.5px] outline-line/55 data-[ui-alternate=true]:bg-[var(--ak-tile-grid-slot-surface-b)]/92 inset-ring-0 transition-[background-color,border-color,opacity,box-shadow] enabled:cursor-pointer enabled:hover:shadow-[inset_0_0_0_1px_var(--ak-accent)] data-[ui-drag-source=true]:opacity-30 data-[ui-drag-target=true]:inset-ring-2 data-[ui-drag-target=true]:inset-ring-accent/60 data-[ui-invalid=true]:inset-ring-2 data-[ui-invalid=true]:inset-ring-danger/35"
		data-board-grid-cell="true"
		data-x={position.x}
		data-y={position.y}
		title={item?.title || item?.uid}
		type="button"
		{...readDataUiFn({
			dataUi: "StudioBoardGridSlot",
			state: {
				dragSource: isDragSource,
				dragTarget: isDragTarget,
				invalid,
				alternate: ((position.x % 2) + (position.y % 2)) % 2 === 1,
			},
		})}
		onClick={(event) => clickCellFn(event, position)}
		onContextMenu={(event) => contextCellFn(event, cell)}
		onKeyDown={(event) => keyDownCellFn(event, cell)}
		onPointerDown={(event) => pointerDownCellFn(event, cell)}
	>
		<BoardGridCellContent
			empty={<Plus className="size-[15%] opacity-35" />}
			materialUids={item?.artwork.default}
		/>
	</button>
);

const BoardGridSurface = ({
	cells,
	edit,
	height,
	items,
	projectId,
	width,
}: BoardGridCommonProps & {
	readonly edit?: {
		readonly dragVisual?: {
			readonly source: BoardGridCell;
			readonly targetKey?: string;
		};
		readonly invalidPositionKeys: ReadonlySet<string>;
	} & Pick<
		useBoardGridEditController.Output,
		"gridRef" | "clickCellFn" | "contextCellFn" | "keyDownCellFn" | "pointerDownCellFn"
	>;

	readonly items: ReadonlyMap<string, ItemSchema.Type>;
	readonly projectId?: string;
}) => {
	const studioEntry = useStudioEntry();

	const positions = Array.from(
		{
			length: width * height,
		},
		(_, index) => ({
			x: index % width,
			y: Math.floor(index / width),
		}),
	);
	const cellsByPosition = new Map(
		cells.map((cell) => [
			positionKeyFn(cell),
			cell,
		]),
	);
	return (
		<Scrollable
			axis="horizontal"
			className="min-w-0 max-w-full"
			data-ui="StudioBoardGrid"
			data-mode={edit === undefined ? "detail" : "edit"}
		>
			<div
				className="mx-auto grid overflow-hidden border border-line bg-surface/78"
				data-ui="StudioBoardGridSurface"
				ref={edit?.gridRef}
				style={{
					gridTemplateColumns: `repeat(${width}, minmax(0, 1fr))`,
					// Fit square cells to the panel width and a viewport-bounded preview height.
					width: `min(100%, calc(70dvh / ${height} * ${width}))`,
					// Gameplay rounds the outer board by 16 px per 512 px world cell.
					borderRadius: `${100 / (32 * width)}% / ${100 / (32 * height)}%`,
				}}
			>
				{positions.map((position) => {
					const key = positionKeyFn(position);
					const cell = cellsByPosition.get(key);
					const item = cell === undefined ? undefined : items.get(cell.itemUid);
					if (edit === undefined) {
						const className =
							"relative grid aspect-square w-full min-w-0 min-h-0 [container-type:inline-size] place-items-center rounded-none border-0 bg-[var(--ak-tile-grid-slot-surface-a)]/92 p-0 text-subtle outline-1 -outline-offset-[0.5px] outline-line/55 data-[ui-alternate=true]:bg-[var(--ak-tile-grid-slot-surface-b)]/92 shadow-none";
						const content = (
							<BoardGridCellContent materialUids={item?.artwork.default} />
						);
						return cell !== undefined &&
							item !== undefined &&
							projectId !== undefined ? (
							<ButtonLink
								data-action={`open item ${item.uid}`}
								from={studioEntry}
								className={`${className} hover:shadow-[inset_0_0_0_1px_var(--ak-accent)]`}
								data-item-uid={item.uid}
								{...readDataUiFn({
									dataUi: "StudioBoardGridSlot",
									state: {
										alternate: ((position.x % 2) + (position.y % 2)) % 2 === 1,
									},
								})}
								key={key}
								params={{
									itemUid: item.uid,
									projectId,
									sectionId: "identity",
								}}
								title={item.title || item.uid}
								to="./items/$itemUid/detail/$sectionId"
							>
								{content}
							</ButtonLink>
						) : (
							<div
								className={className}
								{...readDataUiFn({
									dataUi: "StudioBoardGridSlot",
									state: {
										alternate: ((position.x % 2) + (position.y % 2)) % 2 === 1,
									},
								})}
								key={key}
								title={item?.title || item?.uid}
							>
								{content}
							</div>
						);
					}
					const isDragSource =
						edit.dragVisual !== undefined &&
						edit.dragVisual.source.x === position.x &&
						edit.dragVisual.source.y === position.y;
					return (
						<BoardGridSlot
							cell={cell}
							isDragSource={isDragSource}
							isDragTarget={edit.dragVisual?.targetKey === key}
							invalid={edit.invalidPositionKeys.has(key)}
							item={item}
							key={key}
							clickCellFn={edit.clickCellFn}
							contextCellFn={edit.contextCellFn}
							keyDownCellFn={edit.keyDownCellFn}
							pointerDownCellFn={edit.pointerDownCellFn}
							position={position}
						/>
					);
				})}
			</div>
		</Scrollable>
	);
};

const BoardGridDragPreview = ({
	clientX,
	clientY,
	cellSize,
	materialUids,
}: {
	readonly clientX: number;
	readonly clientY: number;
	readonly cellSize: number;
	readonly materialUids: ItemSchema.Type["artwork"]["default"];
}) => (
	<div
		className="pointer-events-none fixed top-0 left-0 z-[90] grid [container-type:inline-size] place-items-center rounded-lg border border-accent bg-surface-raised/95 text-foreground shadow-2xl"
		data-ui="StudioBoardGridDragPreview"
		style={{
			transform: `translate3d(${clientX + 12}px, ${clientY + 12}px, 0)`,
			width: cellSize,
			height: cellSize,
		}}
	>
		<BoardGridCellContent materialUids={materialUids} />
	</div>
);

const BoardGridEdit = ({
	cells,
	height,
	invalidCells,
	onCellsChangeFn,
	width,
}: BoardGridEditProps) => {
	const { items } = useStudioItemSearchOptions();
	const {
		gridRef,
		dragVisual,
		pickerCell,
		closePickerFn,
		selectItemFn,
		clickCellFn,
		contextCellFn,
		keyDownCellFn,
		pointerDownCellFn,
	} = useBoardGridEditController({
		cells,
		height,
		onCellsChangeFn,
		width,
	});

	const dragSource = dragVisual?.source;
	const dragTargetKey = dragVisual?.targetKey;
	// Pointer pixels belong to the existing preview owner; only source/target affect cells.
	const surface = useMemo(
		() => (
			<BoardGridSurface
				cells={cells}
				edit={{
					dragVisual:
						dragSource === undefined
							? undefined
							: {
									source: dragSource,
									targetKey: dragTargetKey,
								},
					gridRef,
					invalidPositionKeys: new Set(invalidCells?.map(positionKeyFn)),
					clickCellFn,
					contextCellFn,
					keyDownCellFn,
					pointerDownCellFn,
				}}
				height={height}
				items={items}
				width={width}
			/>
		),
		[
			cells,
			height,
			width,
			items,
			invalidCells,
			clickCellFn,
			contextCellFn,
			keyDownCellFn,
			pointerDownCellFn,
			dragSource,
			dragTargetKey,
			gridRef,
		],
	);

	const dragArtwork =
		dragVisual === undefined
			? undefined
			: items.get(dragVisual.source.itemUid)?.artwork.default;
	return (
		<>
			{surface}
			{pickerCell === undefined ? null : (
				<BoardItemPicker
					onCloseFn={closePickerFn}
					onSelectFn={selectItemFn}
				/>
			)}
			{dragVisual === undefined || dragArtwork === undefined
				? null
				: createPortal(
						<BoardGridDragPreview
							clientX={dragVisual.clientX}
							clientY={dragVisual.clientY}
							cellSize={dragVisual.cellSize}
							materialUids={dragArtwork}
						/>,
						document.body,
					)}
		</>
	);
};

/** Presents one authored board and adds editing gestures only in edit mode. */
export const BoardGrid = (props: BoardGridProps) =>
	props.mode === "detail" ? <BoardGridSurface {...props} /> : <BoardGridEdit {...props} />;
