import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { readBoardSizeFn } from "~/game-runtime/fn/readBoardSizeFn";
import { readGridLocationClaimsFn } from "~/item-location/fn/readGridLocationClaimsFn";
import { readPhysicalRootOriginFn } from "~/item-location/fn/readPhysicalRootOriginFn";
import { readAuthoredSpaceIdsFn } from "~/space/fn/readAuthoredSpaceIdsFn";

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
	readonly config: GameConfigSchema.Type;
	readonly runtime: RuntimeSchema.Type;
	readonly space: number;
}) => {
	const claims = readGridLocationClaimsFn({
		runtime,
	}).filter((claim) => claim.location.space === space);
	const active =
		space === runtime.currentSpace ||
		space === runtime.previousSpace ||
		Object.hasOwn(runtime.templateUidBySpace, space) ||
		claims.length > 0 ||
		runtime.items.some(
			(item) =>
				readPhysicalRootOriginFn(item.location)?.space === space ||
				Object.values(item.inventories ?? {}).includes(space),
		);
	if (!active)
		return readAuthoredSpaceIdsFn(config).has(space)
			? `Space ${space} is defined in the project but has not been created in this Board runtime.`
			: `Space ${space} does not exist in the project or this Board runtime.`;
	const size = readBoardSizeFn({
		config,
		runtime,
		space,
	});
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
			`- ${symbol} = ${item?.item.title ?? "Unknown item"} [item template:${item?.item.uid ?? "unknown"}; live instance:${claim.itemId}] at (x=${x}, y=${y})${claim.kind === "delivery-origin" ? "; delivery origin reserved, item is in transit" : "; item on Board"}`,
		);
	});
	const width = Math.max(
		String(size.width - 1).length,
		symbolFn(Math.max(0, claims.length - 1)).length,
	);
	const rowWidth = String(size.height - 1).length;
	const lines = [
		`Space: ${space} (active${space === runtime.currentSpace ? ", current" : ""})`,
		`Board: ${size.width} × ${size.height}; occupied or reserved: ${claims.length}`,
		`Template: ${runtime.templateUidBySpace[space] ?? "none"}`,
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
				(_, x) => (cells.get(`${x},${y}`) ?? ".").padStart(width),
			).join(" ")}`,
		);
	lines.push(
		"Legend: . = empty and free. Letter symbols identify one live item or a reserved delivery-origin cell; read the matching entry below.",
		...legend,
	);
	return lines.join("\n");
};
