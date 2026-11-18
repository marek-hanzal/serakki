import { Effect } from "effect";
import {
	DataTexture,
	LinearFilter,
	RGBAFormat,
	UnsignedByteType,
	Vector4,
	type Node,
	type Texture,
} from "three/webgpu";
import { exp, rtt, texture, uniform, uv, vec2, vec3, vec4 } from "three/tsl";
import { gaussianBlur } from "three/addons/tsl/display/GaussianBlurNode.js";
import type { SurfaceLayout } from "~/game-scene/type/SurfaceLayout";
import type { SceneView } from "~/tile-rendering/type/SceneView";

export namespace createAtmosphereBloomFx {
	export interface Frame {
		readonly field: Texture;
		readonly fieldSize: number;
		readonly board: SurfaceLayout;
		readonly view: SceneView;
		readonly width: number;
		readonly height: number;
		readonly enabled: boolean;
	}
	export interface Owner {
		readonly node: Node<"vec4">;
		readonly isEnabledFn: () => boolean;
		readonly updateFx: (frame: Frame) => Effect.Effect<void>;
		readonly closeFx: Effect.Effect<void>;
	}
}

/** The existing spatial optical response, with native separable blur bounded to 512 pixels. */
export const createAtmosphereBloomFx = Effect.fn("createAtmosphereBloomFx")(function* (
	source: Node<"vec4">,
) {
	const blank = new DataTexture(new Uint8Array(4), 1, 1, RGBAFormat, UnsignedByteType);
	blank.generateMipmaps = false;
	blank.minFilter = blank.magFilter = LinearFilter;
	blank.needsUpdate = true;
	const field = texture(blank),
		board = uniform(new Vector4()),
		view = uniform(new Vector4()),
		viewport = uniform(new Vector4(1, 1, 1, 0));
	// Fullscreen QuadMesh UVs are already top-down, matching the camera inverse.
	const screen = uv().mul(viewport.xy);
	const horizontal = screen.x.sub(view.x).div(view.z),
		vertical = screen.y.sub(view.y).div(view.z);
	const point = vec2(
		horizontal.mul(Math.SQRT1_2).add(vertical.mul(Math.SQRT2)),
		horizontal.mul(-Math.SQRT1_2).add(vertical.mul(Math.SQRT2)),
	);
	const normalized = point.sub(board.xy).div(board.zw).clamp(0, 1);
	const lut = normalized.mul(viewport.z).add(viewport.w);
	const strength = field.sample(lut.mul(vec2(0.5, 1)).add(vec2(0.5, 0))).b;
	const extracted = rtt(vec4(source.rgb.mul(strength), 0), 1, 1);
	const blurred = gaussianBlur(extracted, vec2(1, 1), 3);
	const energy = source.rgb.div(source.a.max(0.00001));
	const combined = vec3(1).sub(vec3(1).sub(energy).mul(exp(blurred.rgb.negate())));
	let enabled = false,
		closed = false;
	const closeExitFx = yield* Effect.cached(
		Effect.sync(() => {
			closed = true;
			enabled = false;
		}).pipe(
			Effect.ensuring(Effect.sync(() => blurred.dispose())),
			Effect.ensuring(Effect.sync(() => extracted.dispose())),
			Effect.ensuring(Effect.sync(() => blank.dispose())),
			Effect.exit,
			Effect.uninterruptible,
		),
	);
	return {
		node: vec4(combined.mul(source.a), source.a),
		isEnabledFn: () => enabled,
		updateFx: Effect.fnUntraced(function* (frame: createAtmosphereBloomFx.Frame) {
			if (closed) return;
			enabled = frame.enabled;
			field.value = frame.field;
			board.value.set(frame.board.x, frame.board.y, frame.board.width, frame.board.height);
			view.value.set(frame.view.x, frame.view.y, frame.view.scale, 0);
			viewport.value.set(
				frame.width,
				frame.height,
				(frame.fieldSize - 1) / frame.fieldSize,
				0.5 / frame.fieldSize,
			);
			const scale = Math.min(1, 512 / Math.max(frame.width, frame.height));
			extracted.width = Math.max(1, Math.round(frame.width * scale));
			extracted.height = Math.max(1, Math.round(frame.height * scale));
			extracted.setSize(extracted.width, extracted.height);
		}),
		closeFx: closeExitFx.pipe(
			Effect.flatMap((exit) => exit),
			Effect.uninterruptible,
		),
	} satisfies createAtmosphereBloomFx.Owner;
});
