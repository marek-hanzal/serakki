interface Box {
	readonly type: string;
	/** Payload offset, after the size and type fields. */
	readonly start: number;
	readonly end: number;
}

const readTypeFn = (view: DataView, offset: number) =>
	String.fromCharCode(
		view.getUint8(offset),
		view.getUint8(offset + 1),
		view.getUint8(offset + 2),
		view.getUint8(offset + 3),
	);

/** ISOBMFF boxes in `[from, to)`; `undefined` when a box overruns its parent. */
const readBoxesFn = (view: DataView, from: number, to: number) => {
	const boxes: Array<Box> = [];
	let offset = from;
	while (offset + 8 <= to) {
		const size32 = view.getUint32(offset);
		const large = size32 === 1;
		if (large && offset + 16 > to) return undefined;
		let size = size32;
		if (size32 === 0) size = to - offset;
		else if (large) size = Number(view.getBigUint64(offset + 8));
		const start = offset + (large ? 16 : 8);
		if (size < start - offset || offset + size > to) return undefined;
		boxes.push({
			type: readTypeFn(view, offset + 4),
			start,
			end: offset + size,
		});
		offset += size;
	}
	return boxes;
};

/** Primary item ID from `pitm`, read only within its box. */
const readPrimaryItemFn = (view: DataView, pitm: Box) => {
	const wide = view.getUint8(pitm.start) !== 0;
	if (pitm.start + (wide ? 8 : 6) > pitm.end) return undefined;
	return wide ? view.getUint32(pitm.start + 4) : view.getUint16(pitm.start + 4);
};

/** 1-based `ipco` indices `ipma` associates with `item`, read only within its box. */
const readAssociationsFn = (view: DataView, ipma: Box, item: number) => {
	if (ipma.start + 8 > ipma.end) return undefined;
	const itemWidth = view.getUint8(ipma.start) < 1 ? 2 : 4;
	const indexWidth = (view.getUint8(ipma.start + 3) & 1) === 1 ? 2 : 1;
	const indices: Array<number> = [];
	let offset = ipma.start + 8;
	for (let entry = view.getUint32(ipma.start + 4); entry > 0; entry -= 1) {
		if (offset + itemWidth + 1 > ipma.end) return undefined;
		const id = itemWidth === 2 ? view.getUint16(offset) : view.getUint32(offset);
		const count = view.getUint8(offset + itemWidth);
		offset += itemWidth + 1;
		if (offset + count * indexWidth > ipma.end) return undefined;
		for (let association = 0; association < count; association += 1) {
			// The high bit marks an essential property.
			if (id === item)
				indices.push(
					indexWidth === 2
						? view.getUint16(offset) & 0x7fff
						: view.getUint8(offset) & 0x7f,
				);
			offset += indexWidth;
		}
	}
	return indices;
};

/**
 * Reads the primary item's `ispe` without decoding. `undefined` means the header does not state
 * it (or is not AVIF), and the caller must decode. libavif decodes without applying `irot` or
 * `clap`, so for a conforming file `ispe` equals the decoded size.
 */
export const readAvifSizeFn = (bytes: Uint8Array) => {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const meta = readBoxesFn(view, 0, view.byteLength)?.find(({ type }) => type === "meta");
	if (meta === undefined) return undefined;
	const children = readBoxesFn(view, meta.start + 4, meta.end);
	const pitm = children?.find(({ type }) => type === "pitm");
	const iprp = children?.find(({ type }) => type === "iprp");
	if (pitm === undefined || iprp === undefined || pitm.start + 4 > pitm.end) return undefined;
	const primary = readPrimaryItemFn(view, pitm);
	const properties = readBoxesFn(view, iprp.start, iprp.end);
	const ipco = properties?.find(({ type }) => type === "ipco");
	const ipma = properties?.find(({ type }) => type === "ipma");
	const items = ipco === undefined ? undefined : readBoxesFn(view, ipco.start, ipco.end);
	if (primary === undefined || ipma === undefined || items === undefined) return undefined;
	const ispe = readAssociationsFn(view, ipma, primary)
		?.map((index) => items[index - 1])
		.find((property) => property?.type === "ispe");
	if (ispe === undefined || ispe.start + 12 > ispe.end) return undefined;
	return {
		width: view.getUint32(ispe.start + 4),
		height: view.getUint32(ispe.start + 8),
	};
};
