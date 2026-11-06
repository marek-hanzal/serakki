import { readSingleLineValueFn } from "~/game-config-diagnostic/fn/readSingleLineValueFn";
import { isSpaceCellFn } from "~/space/fn/isSpaceCellFn";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { readBoardGeometryFn } from "~/game-runtime/fn/readBoardGeometryFn";
import { readGridLocationClaimsFn } from "~/item-location/fn/readGridLocationClaimsFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";

const symbolFn = (index: number) => {
	let symbol = "";
	for (let value = index + 1; value > 0; value = Math.floor((value - 1) / 26))
		symbol = String.fromCharCode(65 + ((value - 1) % 26)) + symbol;
	return symbol;
};

/** Renders a complete active Space or explains why the requested Space has no Board yet. */
export const readBoardSnapshotTextFn = ({
	config,
	runtime,
	space,
}: {
	readonly config: GameConfig;
	readonly runtime: RuntimeSchema.Type;
	readonly space: string;
}) => {
	const claims = readGridLocationClaimsFn({
		runtime,
	}).filter((claim) => claim.location.space === space);
	if (!Object.hasOwn(runtime.spaceUidByInstance, space))
		return config.spaces.some(
			({ uid }) =>
				readSpaceInstanceIdFn({
					spaceUid: uid,
				}) === space,
		)
			? `Space instance ${readSingleLineValueFn(space)} has not been initialized.`
			: `Space instance ${readSingleLineValueFn(space)} does not exist in this Board runtime.`;
	const size = readBoardGeometryFn({
		config,
		runtime,
		space,
	});
	if (size === undefined)
		return `Space instance ${readSingleLineValueFn(space)} has no valid definition.`;
	const itemsById = new Map(
		runtime.items.map((item) => [
			item.id,
			item,
		]),
	);
	const cells = new Map<string, string>();
	const legend: string[] = [];
	claims.forEach((claim, index) => {
		const item = itemsById.get(claim.itemId);
		const symbol = symbolFn(index);
		const { x, y } = claim.location.position;
		cells.set(`${x},${y}`, symbol);
		legend.push(
			`- ${symbol} = ${readSingleLineValueFn(item?.item.title ?? "Unknown item")} [item definition:${readSingleLineValueFn(item?.item.uid ?? "unknown")}; live instance:${readSingleLineValueFn(claim.itemId)}] at (x=${x}, y=${y})${claim.kind === "delivery-origin" ? "; delivery origin reserved, item is in transit" : "; item on Board"}`,
		);
	});
	const width = Math.max(
		String(size.width - 1).length,
		symbolFn(Math.max(0, claims.length - 1)).length,
	);
	const rowWidth = String(size.height - 1).length;
	const lines = [
		`Space: ${readSingleLineValueFn(space)} (active${space === runtime.currentSpace ? ", current" : ""})`,
		`Board: ${size.width} × ${size.height}; playable: ${size.width * size.height - size.mask.length}; occupied or reserved: ${claims.length}`,
		`Space: ${readSingleLineValueFn(runtime.spaceUidByInstance[space] ?? "none")}`,
		"Map: each cell contains one symbol. Column headers are x, row headers are y; (0,0) is the top-left cell. X increases right, Y increases down.",
		`${"x".padStart(rowWidth)}  ${Array.from(
			{
				length: size.width,
			},
			(_, x) => String(x).padStart(width),
		).join(" ")}`,
		"y",
	];
	for (let y = 0; y < size.height; y++)
		lines.push(
			`${String(y).padStart(rowWidth)}  ${Array.from(
				{
					length: size.width,
				},
				(_, x) =>
					(isSpaceCellFn({
						geometry: size,
						position: {
							x,
							y,
						},
					})
						? (cells.get(`${x},${y}`) ?? ".")
						: "#"
					).padStart(width),
			).join(" ")}`,
		);
	lines.push(
		"Legend: . = empty and free; # = disabled, absent Board surface. Letter symbols identify one live item or a reserved delivery-origin cell; read the matching entry below.",
		...legend,
	);
	return lines.join("\n");
};
