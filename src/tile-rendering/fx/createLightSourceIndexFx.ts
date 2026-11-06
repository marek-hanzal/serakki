import { Effect } from "effect";
import { DataTexture, UnsignedByteType, NearestFilter, RGBAFormat, Vector4 } from "three/webgpu";
import type { PointLight } from "~/lighting/type/PointLight";
import type { LightSourceIndex } from "~/tile-rendering/type/LightSourceIndex";

export namespace createLightSourceIndexFx {
	export interface Bounds {
		readonly x: number;
		readonly y: number;
		readonly width: number;
		readonly height: number;
	}
	export interface Owner {
		readonly frame: LightSourceIndex;
		readonly updateFx: (sources: readonly PointLight[], bounds: Bounds) => Effect.Effect<void>;
		readonly closeFx: Effect.Effect<void>;
	}
}

const span = 2,
	textureWidth = 256,
	maximumTexels = 16_384,
	maximumCells = 4096,
	maximumReferences = 65_536;

interface Grid {
	readonly originX: number;
	readonly originY: number;
	readonly columns: number;
	readonly rows: number;
}

// Float32 source coordinates match the two existing GPU tables. A small margin includes
// border candidates conservatively; the original per-fragment radius test remains authoritative.
const readCellsFn = (source: PointLight, grid: Grid) => {
	const { originX, originY, columns, rows } = grid;
	const x = Math.fround(source.x),
		y = Math.fround(source.y),
		radius = Math.abs(Math.fround(source.radius));
	const margin = 1e-5 * Math.max(1, Math.abs(x), Math.abs(y), radius),
		reach = radius + margin;
	const left = Math.max(0, Math.floor((x - reach - originX) / span)),
		right = Math.min(columns - 1, Math.floor((x + reach - originX) / span));
	const top = Math.max(0, Math.floor((y - reach - originY) / span)),
		bottom = Math.min(rows - 1, Math.floor((y + reach - originY) / span));
	const cells: number[] = [];
	for (let cy = top; cy <= bottom; cy++)
		for (let cx = left; cx <= right; cx++) {
			const minX = originX + cx * span,
				minY = originY + cy * span;
			const dx = Math.max(minX - x, 0, x - minX - span),
				dy = Math.max(minY - y, 0, y - minY - span);
			if (dx * dx + dy * dy <= reach * reach) cells.push(cy * columns + cx);
		}
	return cells;
};

/** One bounded, camera-independent light index; disabled/overfull grids retain the exact full loop. */
export const createLightSourceIndexFx = Effect.fn("createLightSourceIndexFx")(function* () {
	const texture = new DataTexture(new Uint8Array(4), 1, 1, RGBAFormat, UnsignedByteType);
	texture.generateMipmaps = false;
	texture.minFilter = texture.magFilter = NearestFilter;
	texture.needsUpdate = true;
	const bounds = new Vector4(0, 0, 0, 0),
		layout = new Vector4(0, 0, 0, 0);
	let previous: readonly number[] = [];
	let closed = false;
	return {
		frame: {
			texture,
			bounds,
			layout,
		},
		updateFx: Effect.fnUntraced(function* (
			sources: readonly PointLight[],
			area: createLightSourceIndexFx.Bounds,
		) {
			if (closed) return;
			const originX = Math.floor(area.x / span) * span,
				originY = Math.floor(area.y / span) * span;
			const columns = Math.max(1, Math.ceil((area.x + area.width - originX) / span)),
				rows = Math.max(1, Math.ceil((area.y + area.height - originY) / span));
			if (sources.length < 8 || columns * rows > maximumCells) {
				layout.w = 0;
				previous = [];
				return;
			}
			const key = [
				originX,
				originY,
				columns,
				rows,
				...sources.flatMap(({ x, y, radius }) => [
					Math.fround(x),
					Math.fround(y),
					Math.fround(radius),
				]),
			];
			if (previous.length === key.length && key.every((v, i) => v === previous[i])) return;
			previous = key;
			layout.w = 0;
			if (key.some((v) => !Number.isFinite(v))) return;
			const cells = columns * rows,
				words = Math.ceil(sources.length / 32);
			if (cells * words > maximumTexels) return;
			const grid = {
					originX,
					originY,
					columns,
					rows,
				},
				memberships: number[][] = [];
			let references = 0;
			// Dense overlap cannot skip enough work to repay index traversal.
			const limit = Math.min(maximumReferences, sources.length * cells * 0.5);
			for (const source of sources) {
				const members = readCellsFn(source, grid);
				references += members.length;
				if (references > limit) return;
				memberships.push(members);
			}
			const height = Math.max(1, Math.ceil((cells * words) / textureWidth));
			const masks = new Uint32Array(cells * words),
				data = new Uint8Array(textureWidth * height * 4);
			for (const [sourceIndex, members] of memberships.entries())
				for (const cell of members)
					masks[cell * words + Math.floor(sourceIndex / 32)] |= 1 << (sourceIndex % 32);
			for (const [index, mask] of masks.entries()) {
				data[index * 4] = mask & 255;
				data[index * 4 + 1] = (mask >>> 8) & 255;
				data[index * 4 + 2] = (mask >>> 16) & 255;
				data[index * 4 + 3] = mask >>> 24;
			}
			// biome-ignore lint/plugin/review-if-heavy-block: Grid budget, cache reuse, numeric admission and native texture resizing protect different steps of index publication.
			if (texture.image.width !== textureWidth || texture.image.height !== height)
				texture.dispose();
			texture.image = {
				data,
				width: textureWidth,
				height,
			};
			texture.needsUpdate = true;
			bounds.set(originX, originY, span, columns);
			layout.set(rows, words, textureWidth, 1);
		}),
		closeFx: Effect.sync(() => {
			if (closed) return;
			closed = true;
			previous = [];
			layout.w = 0;
			texture.dispose();
			texture.image = {
				data: new Uint8Array(4),
				width: 1,
				height: 1,
			};
		}),
	} satisfies createLightSourceIndexFx.Owner;
});
