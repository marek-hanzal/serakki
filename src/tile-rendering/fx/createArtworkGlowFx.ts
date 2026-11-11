import { Effect } from "effect";
import {
	CustomBlending,
	EqualStencilFunc,
	AddEquation,
	OneFactor,
	SrcAlphaFactor,
	ZeroFactor,
	Mesh,
	MeshBasicMaterial,
	PlaneGeometry,
	type MeshBasicNodeMaterial,
	type Texture,
} from "three/webgpu";
import { match, P } from "ts-pattern";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import { readLightRadianceFn } from "~/lighting/fn/readLightRadianceFn";
import { boardStencil } from "~/tile-rendering/constant/boardStencil";

export namespace createArtworkGlowFx {
	export interface Owner {
		readonly updateFx: (input: {
			readonly glow?: MaterialSchema.Type["glow"];
			readonly texture?: Texture;
			readonly bloom?: Texture;
			readonly size: number;
			readonly clipToBoard?: boolean;
		}) => Effect.Effect<void>;
		readonly closeFx: Effect.Effect<void>;
	}
}

/** Independent Glow retains its authored image, offset and optical radius; it emits no physical light. */
export const createArtworkGlowFx = Effect.fn("createArtworkGlowFx")(function* (
	primary: Mesh<PlaneGeometry, MeshBasicNodeMaterial>,
) {
	const glow = new Mesh(
		new PlaneGeometry(1, 1),
		new MeshBasicMaterial({
			fog: false,
			transparent: true,
			depthWrite: false,
			depthTest: false,
			// The live Board's optical target contains the top mask.
			// Stencil-free captures draw the complete Glow.
			stencilWrite: true,
			stencilWriteMask: 0,
			stencilFuncMask: boardStencil.top,
			stencilRef: boardStencil.top,
			stencilFunc: EqualStencilFunc,
			blending: CustomBlending,
			blendEquation: AddEquation,
			blendSrc: SrcAlphaFactor,
			blendDst: OneFactor,
			blendSrcAlpha: ZeroFactor,
			blendDstAlpha: OneFactor,
			toneMapped: false,
		}),
	);
	const halo = new Mesh(glow.geometry, glow.material.clone());
	glow.name = "MaterialGlow";
	halo.name = "MaterialGlowBloom";
	for (const mesh of [
		glow,
		halo,
	]) {
		mesh.layers.set(1);
		mesh.visible = false;
		primary.parent?.add(mesh);
	}
	return {
		updateFx: Effect.fnUntraced(function* (input) {
			const admitted = match(input)
				.with(
					{
						glow: P.select("definition", P.not(undefined)),
						texture: P.select("texture", P.not(undefined)),
					},
					(selected) => selected,
				)
				.otherwise(() => undefined);
			if (admitted === undefined) {
				glow.visible = false;
				halo.visible = false;
				return;
			}
			const { definition, texture } = admitted;
			glow.visible = definition.intensity > 0;
			halo.visible =
				glow.visible && definition.bloom.intensity > 0 && input.bloom !== undefined;
			if (!glow.visible) return;
			// Held artwork can leave the Board; its optical siblings follow without the floor mask.
			glow.material.stencilWrite = input.clipToBoard !== false;
			halo.material.stencilWrite = input.clipToBoard !== false;
			const energy = readLightRadianceFn({
				color: Number.parseInt(definition.color.slice(1), 16),
				intensity: definition.intensity,
			});
			glow.material.color.setRGB(energy.red, energy.green, energy.blue);
			glow.renderOrder = primary.renderOrder + 2;
			halo.renderOrder = primary.renderOrder + 3;
			glow.material.opacity = primary.material.opacity;
			if (glow.material.map !== texture) {
				glow.material.map = texture;
				glow.material.needsUpdate = true;
			}
			glow.scale.set(primary.scale.x, primary.scale.y, 1);
			glow.position.set(
				primary.position.x + (input.size * definition.offset.x) / 100,
				primary.position.y + primary.scale.y / 2 - (input.size * definition.offset.y) / 100,
				1,
			);
			halo.material.color
				.copy(glow.material.color)
				.multiplyScalar(definition.bloom.intensity);
			halo.material.opacity = primary.material.opacity;
			if (halo.material.map !== input.bloom) {
				halo.material.map = input.bloom ?? null;
				halo.material.needsUpdate = true;
			}
			halo.position.copy(glow.position);
			halo.scale.copy(glow.scale).multiplyScalar(1 + 2 * definition.bloom.radius);
		}),
		closeFx: Effect.sync(() => glow.removeFromParent()).pipe(
			Effect.ensuring(Effect.sync(() => halo.removeFromParent())),
			Effect.ensuring(Effect.sync(() => glow.geometry.dispose())),
			Effect.ensuring(Effect.sync(() => glow.material.dispose())),
			Effect.ensuring(Effect.sync(() => halo.material.dispose())),
		),
	} satisfies createArtworkGlowFx.Owner;
});
