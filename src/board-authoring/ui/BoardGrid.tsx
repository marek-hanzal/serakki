import { useStudioEntry } from "~/editor-entry/ui/useStudioEntry";
import { Plus } from "lucide-react";
import { type ReactNode, useMemo } from "react";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { EditorItemThumbnail } from "~/authoring-form/ui/EditorItemThumbnail";
import { useEditorItemSearchOptions } from "~/authoring-form/ui/useEditorItemSearchOptions";
import { BoardItemPicker } from "~/board-authoring/ui/BoardItemPicker";
import type { BoardGridCell } from "~/board-authoring/type/BoardGridCell";
import type { BoardGridPosition } from "~/board-authoring/type/BoardGridPosition";
import { useBoardGridEditController } from "~/board-authoring/ui/useBoardGridEditController";
import { useBoardGridViewportController } from "~/board-authoring/ui/useBoardGridViewportController";
import { EditorNumberControl } from "~/editor-control/ui/EditorNumberControl";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { ButtonLink } from "~/ui/ui/ButtonLink";

interface BoardGridCommonProps extends useBoardGridViewportController.Props {}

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
	resourceUids,
}: {
	readonly empty?: ReactNode;
	readonly resourceUids: ItemSchema.Type["artwork"]["default"] | undefined;
}) => (
	<>
		{resourceUids === undefined ? (
			empty
		) : (
			<EditorItemThumbnail
				className="absolute inset-[11%] size-[78%] border-0 bg-transparent"
				resourceUids={resourceUids}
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
			dataUi: "EditorBoardGridSlot",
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
			resourceUids={item?.artwork.default}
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

	const {
		origin,
		visibleWidth,
		visibleHeight,
		windowSize,
		positions,
		cellsByPosition,
		changeXFn,
		changeYFn,
	} = useBoardGridViewportController({
		cells,
		width,
		height,
	});
	return (
		<div
			className="min-w-0 max-w-full overflow-x-auto"
			data-ui="EditorBoardGrid"
			data-mode={edit === undefined ? "detail" : "edit"}
		>
			{width > windowSize || height > windowSize ? (
				<div
					className="mb-3 grid gap-3"
					data-ui="EditorBoardGridWindow"
				>
					<p className="text-sm text-subtle">
						{width} × {height} · X {origin.x}–{origin.x + visibleWidth - 1} · Y{" "}
						{origin.y}–{origin.y + visibleHeight - 1}
					</p>
					<div className="flex gap-3">
						{width > windowSize ? (
							<EditorNumberControl
								label="X"
								max={width - windowSize}
								min={0}
								name="board-window-x"
								onChangeFn={changeXFn}
								value={origin.x}
							/>
						) : null}
						{height > windowSize ? (
							<EditorNumberControl
								label="Y"
								max={height - windowSize}
								min={0}
								name="board-window-y"
								onChangeFn={changeYFn}
								value={origin.y}
							/>
						) : null}
					</div>
				</div>
			) : null}
			<div
				className="mx-auto grid overflow-hidden border border-line bg-surface/78"
				data-ui="EditorBoardGridSurface"
				ref={edit?.gridRef}
				style={{
					gridTemplateColumns: `repeat(${Math.max(1, visibleWidth)}, minmax(0, 1fr))`,
					// Fit square cells to the panel width and a viewport-bounded preview height.
					width: `min(100%, calc(70dvh / ${Math.max(1, visibleHeight)} * ${Math.max(1, visibleWidth)}))`,
					// Gameplay rounds the outer board by 16 px per 512 px world cell.
					borderRadius: `${100 / (32 * Math.max(1, visibleWidth))}% / ${100 / (32 * Math.max(1, visibleHeight))}%`,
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
							<BoardGridCellContent resourceUids={item?.artwork.default} />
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
									dataUi: "EditorBoardGridSlot",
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
								to="./editor/items/$itemUid/detail/$sectionId"
							>
								{content}
							</ButtonLink>
						) : (
							<div
								className={className}
								{...readDataUiFn({
									dataUi: "EditorBoardGridSlot",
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
		</div>
	);
};

const BoardGridDragPreview = ({
	clientX,
	clientY,
	cellSize,
	resourceUids,
}: {
	readonly clientX: number;
	readonly clientY: number;
	readonly cellSize: number;
	readonly resourceUids: ItemSchema.Type["artwork"]["default"];
}) => (
	<div
		className="pointer-events-none fixed top-0 left-0 z-[90] grid [container-type:inline-size] place-items-center rounded-lg border border-accent bg-surface-raised/95 text-foreground shadow-2xl"
		data-ui="EditorBoardGridDragPreview"
		style={{
			transform: `translate3d(${clientX + 12}px, ${clientY + 12}px, 0)`,
			width: cellSize,
			height: cellSize,
		}}
	>
		<BoardGridCellContent resourceUids={resourceUids} />
	</div>
);

const BoardGridEdit = ({
	cells,
	height,
	invalidCells,
	onCellsChangeFn,
	width,
}: BoardGridEditProps) => {
	const { items } = useEditorItemSearchOptions();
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
			{dragVisual === undefined || dragArtwork === undefined ? null : (
				<BoardGridDragPreview
					clientX={dragVisual.clientX}
					clientY={dragVisual.clientY}
					cellSize={dragVisual.cellSize}
					resourceUids={dragArtwork}
				/>
			)}
		</>
	);
};

/** Presents one authored board and adds editing gestures only in edit mode. */
export const BoardGrid = (props: BoardGridProps) =>
	props.mode === "detail" ? <BoardGridSurface {...props} /> : <BoardGridEdit {...props} />;
