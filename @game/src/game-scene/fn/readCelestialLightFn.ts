import type { CelestialLight } from "~/lighting/type/CelestialLight";
import type { AtmosphereLighting } from "~/atmosphere/type/AtmosphereLighting";

const celestialMaterialArcTiltDegrees = 80;

/** Material Sun and Moon keys: each body's arc tilts toward the fixed camera, in its exact billboard basis. */
export const readCelestialLightFn = (lighting: AtmosphereLighting): CelestialLight => {
	const readBodyFn = (
		kind: "sun" | "moon",
	): readonly [
		number,
		number,
		number,
		number,
	] => {
		let x = 0,
			y = 0,
			z = 0,
			strength = 0;
		for (const body of lighting.bodies) {
			if (body.kind !== kind) continue;
			// A vertical arc across the image leans toward the viewer; ground shadows keep their own orbit.
			const phase = ((315 - body.angle) * Math.PI) / 180;
			const tilt = (celestialMaterialArcTiltDegrees * Math.PI) / 180;
			const side = -Math.cos(phase);
			const forward = Math.sin(phase) * Math.cos(tilt);
			const dx = (side + forward) * Math.SQRT1_2;
			const dy = (-side + forward) * Math.SQRT1_2;
			const dz = Math.sin(phase) * Math.sin(tilt);
			// The fixed camera's exact billboard basis, after authored Board Y reflection.
			x += (dx - dy) * Math.SQRT1_2 * body.strength;
			y += ((-(dx + dy) * Math.SQRT1_2) / 2 + (dz * Math.sqrt(3)) / 2) * body.strength;
			z += ((dx + dy) * Math.sqrt(3 / 8) + dz / 2) * body.strength;
			strength += body.strength;
		}
		return [
			x,
			y,
			z,
			strength,
		];
	};
	return [
		...readBodyFn("sun"),
		...readBodyFn("moon"),
	];
};
