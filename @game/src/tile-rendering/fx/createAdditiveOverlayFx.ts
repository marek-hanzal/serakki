import { Effect } from "effect";
import {
	CustomBlending,
	AddEquation,
	OneFactor,
	SrcAlphaFactor,
	ZeroFactor,
	Mesh,
	MeshBasicMaterial,
	PlaneGeometry,
	type MeshBasicNodeMaterial,
} from "three/webgpu";

/**
 * Attaches one hidden additive optical plane beside its primary artwork, on the optical layer outside
 * the depth/AO pass. A `shared` overlay lends its geometry; the material is always owned by the result.
 */
export const createAdditiveOverlayFx = Effect.fn("createAdditiveOverlayFx")(function* (
	primary: Mesh<PlaneGeometry, MeshBasicNodeMaterial>,
	shared?: Mesh<PlaneGeometry, MeshBasicMaterial>,
) {
	const overlay =
		shared === undefined
			? new Mesh(
					new PlaneGeometry(1, 1),
					new MeshBasicMaterial({
						fog: false,
						transparent: true,
						depthWrite: false,
						depthTest: false,
						blending: CustomBlending,
						blendEquation: AddEquation,
						blendSrc: SrcAlphaFactor,
						blendDst: OneFactor,
						blendSrcAlpha: ZeroFactor,
						blendDstAlpha: OneFactor,
						toneMapped: false,
					}),
				)
			: new Mesh(shared.geometry, shared.material.clone());
	overlay.layers.set(1);
	overlay.visible = false;
	primary.parent?.add(overlay);
	return overlay;
});
