import { Effect } from "effect";
import {
	ExtrudeGeometry,
	Shape,
	ShapeGeometry,
	type BufferGeometry,
	type Mesh,
	type MeshBasicMaterial,
	type MeshBasicNodeMaterial,
} from "three/webgpu";
import { readSurfaceMaskShapesFn } from "~/game-scene/fn/readSurfaceMaskShapesFn";
import type { SurfaceLayout } from "~/game-scene/type/SurfaceLayout";
import type { SpaceGeometry } from "~/space/type/SpaceGeometry";

/** The same authored silhouette owns physical floor geometry and canonical receiving cells. */
export const drawMaskFx = Effect.fn("drawMaskFx")(function* ({
	mesh,
	glowMask,
	surface,
	geometry,
}: {
	readonly mesh: Mesh<BufferGeometry, MeshBasicNodeMaterial>;
	readonly glowMask?: Mesh<BufferGeometry, MeshBasicMaterial>;
	readonly surface: SurfaceLayout | null;
	readonly geometry: SpaceGeometry;
}) {
	const shapes = readSurfaceMaskShapesFn({
		surface,
		geometry,
	}).map(({ x, y, width, height, radius }) => {
		const shape = new Shape();
		shape.moveTo(x + radius, y);
		shape.lineTo(x + width - radius, y);
		shape.quadraticCurveTo(x + width, y, x + width, y + radius);
		shape.lineTo(x + width, y + height - radius);
		shape.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
		shape.lineTo(x + radius, y + height);
		shape.quadraticCurveTo(x, y + height, x, y + height - radius);
		shape.lineTo(x, y + radius);
		shape.quadraticCurveTo(x, y, x + radius, y);
		return shape;
	});
	const floor = new ExtrudeGeometry(shapes, {
		depth: 48,
		bevelEnabled: false,
		curveSegments: 8,
	});
	floor.translate(0, 0, -48);
	mesh.geometry.dispose();
	mesh.geometry = floor;
	if (glowMask !== undefined) {
		// The projected top clips Glow without admitting the extruded sides.
		const top = new ShapeGeometry(shapes, 8);
		glowMask.geometry.dispose();
		glowMask.geometry = top;
	}
});
