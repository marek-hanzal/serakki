import { readSingleLineValueFn } from "~/game-config-diagnostic/fn/readSingleLineValueFn";
import { isSpaceCellFn } from "~/space/fn/isSpaceCellFn";
import type { PositionSchema } from "~/item-location/schema/PositionSchema";

export namespace formatBoardSnapshotTextFn {
	export type Props =
		| {
				readonly kind: "not-found" | "invalid-definition";
				readonly space: number;
		  }
		| {
				readonly kind: "ready";
				readonly space: number;
				readonly spaceUid: number;
				readonly current: boolean;
				readonly width: number;
				readonly height: number;
				readonly mask: readonly PositionSchema.Type[];
				readonly items: readonly {
					readonly itemId: number;
					readonly itemUid: number;
					readonly title: string;
					readonly position: PositionSchema.Type;
				}[];
		  };
}

const symbolFn = (index: number) => {
	let symbol = "";
	for (let value = index + 1; value > 0; value = Math.floor((value - 1) / 26))
		symbol = String.fromCharCode(65 + ((value - 1) % 26)) + symbol;
	return symbol;
};

/** Formats pinned Board facts and static titles without reading a gameplay Runtime. */
export const formatBoardSnapshotTextFn = (facts: formatBoardSnapshotTextFn.Props) => {
	const { space } = facts;
	if (facts.kind !== "ready")
		return facts.kind === "not-found"
			? `Space instance ${readSingleLineValueFn(space)} does not exist in this Board runtime.`
			: `Space instance ${readSingleLineValueFn(space)} has no valid definition.`;
	const { items } = facts;
	const size = facts;
	const cells = new Map<string, string>();
	const legend: string[] = [];
	items.forEach((item, index) => {
		const symbol = symbolFn(index);
		const { x, y } = item.position;
		cells.set(`${x},${y}`, symbol);
		legend.push(
			`- ${symbol} = ${readSingleLineValueFn(item.title)} [item definition:${readSingleLineValueFn(item.itemUid)}; live instance:${readSingleLineValueFn(item.itemId)}] at (x=${x}, y=${y}); item on Board`,
		);
	});
	const width = Math.max(
		String(size.width - 1).length,
		symbolFn(Math.max(0, items.length - 1)).length,
	);
	const rowWidth = String(size.height - 1).length;
	const lines = [
		`Space: ${readSingleLineValueFn(space)} (initialized${facts.current ? ", current selection" : ", not selected"})`,
		`Board: ${size.width} × ${size.height}; playable: ${size.width * size.height - size.mask.length}; occupied: ${items.length}`,
		`Authored Space UID: ${readSingleLineValueFn(facts.spaceUid)}`,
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
		"Legend: . = empty and free; # = disabled, absent Board surface. Letter symbols identify one live item; read the matching entry below.",
		...legend,
	);
	return lines.join("\n");
};
