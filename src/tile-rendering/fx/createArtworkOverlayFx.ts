import { Effect } from "effect";
import { Mesh, MeshGeometry, type Shader, type UniformGroup } from "pixi.js";

export namespace createArtworkOverlayFx {
	export interface Input {
		readonly shader: Shader;
		readonly uniforms: UniformGroup;
		readonly label: string;
	}

	export interface Owner {
		readonly mesh: Mesh<MeshGeometry, Shader>;
		readonly closeFx: Effect.Effect<void>;
	}
}

/** Owns an optical quad and its shader/uniform buffers; borrowed textures stay with their leases. */
export const createArtworkOverlayFx = Effect.fn("createArtworkOverlayFx")(function* ({
	shader,
	uniforms,
	label,
}: createArtworkOverlayFx.Input) {
	const geometry = new MeshGeometry({
		positions: new Float32Array(8),
		uvs: new Float32Array([
			0,
			0,
			1,
			0,
			1,
			1,
			0,
			1,
		]),
		indices: new Uint32Array([
			0,
			1,
			2,
			0,
			2,
			3,
		]),
	});
	const mesh = new Mesh({
		geometry,
		shader,
		eventMode: "none",
		blendMode: "screen",
		label,
	});
	mesh.visible = false;
	return {
		mesh,
		closeFx: Effect.sync(() => mesh.destroy()).pipe(
			Effect.ensuring(Effect.sync(() => shader.destroy())),
			Effect.ensuring(Effect.sync(() => uniforms.buffer?.destroy())),
			Effect.ensuring(Effect.sync(() => geometry.destroy(true))),
		),
	} satisfies createArtworkOverlayFx.Owner;
});
