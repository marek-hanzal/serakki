interface Point {
	readonly atMs: number;
	readonly x: number;
	readonly y: number;
}

interface Props {
	readonly from: Point;
	readonly to: Point;
	readonly time: number;
	readonly pixelsPerCell: number;
	readonly seed: number;
}

const noiseValueFn = (seed: number, index: number) => {
	let value = Math.imul(seed ^ index, 0x45d9f3b);
	value = Math.imul(value ^ (value >>> 16), 0x45d9f3b);
	return ((value ^ (value >>> 16)) >>> 0) / 0x7fffffff - 1;
};

const noiseFn = (seed: number, time: number) => {
	const index = Math.floor(time);
	const part = time - index;
	const blend = part * part * (3 - 2 * part);
	const from = noiseValueFn(seed, index);
	return from + (noiseValueFn(seed, index + 1) - from) * blend;
};

/** Cell-space intentions; bounded hand drift stays in CSS pixels at every zoom. */
export const sampleDirectedPointerFn = ({ from, to, time, pixelsPerCell, seed }: Props) => {
	if (time <= from.atMs)
		return {
			x: from.x,
			y: from.y,
		};
	if (time >= to.atMs)
		return {
			x: to.x,
			y: to.y,
		};
	const raw = (time - from.atMs) / (to.atMs - from.atMs);
	const phase = noiseValueFn(seed, Math.round(from.atMs * 1000));
	const warped = raw + 0.28 * phase * raw * (1 - raw);
	const blend = warped ** 3 * (10 - 15 * warped + 6 * warped ** 2);
	const dx = to.x - from.x;
	const dy = to.y - from.y;
	const distance = Math.hypot(dx, dy);
	const bend = Math.min(distance * 0.18, 28 / pixelsPerCell);
	const side = phase < 0 ? -1 : 1;
	const first = side * (0.45 + 0.55 * Math.abs(phase)) * bend;
	const second = first * 0.55 + noiseValueFn(seed, Math.round(to.atMs * 1000)) * bend * 0.65;
	const arc = 3 * (1 - blend) ** 2 * blend * first + 3 * (1 - blend) * blend ** 2 * second;
	// Knots include button contacts: every grip/drop is exact, with quiet settling around it.
	const settle = Math.max(0, Math.min(1, (time - from.atMs) / 150, (to.atMs - time) / 150));
	const envelope = settle * settle * (3 - 2 * settle);
	let driftX: number;
	let driftY: number;
	if (distance === 0) {
		// A resting hand may bump once, then stays put until the next authored action.
		const delay = 1800 + (phase + 1) * 800;
		const progress =
			to.atMs - from.atMs - delay < 700
				? 0
				: Math.max(0, Math.min(1, (time - from.atMs - delay) / 350));
		const nudge = progress * progress * (3 - 2 * progress) * 0.45;
		driftX = noiseValueFn(seed + 4, Math.round(from.atMs * 1000)) * nudge;
		driftY = noiseValueFn(seed + 5, Math.round(from.atMs * 1000)) * nudge;
	} else {
		driftX = noiseFn(seed, time / 240) * 1.25 + noiseFn(seed + 1, time / 75) * 0.3;
		driftY = noiseFn(seed + 2, time / 280) * 1.25 + noiseFn(seed + 3, time / 85) * 0.3;
	}
	return {
		x:
			from.x +
			dx * blend -
			(distance ? (dy / distance) * arc : 0) +
			(driftX * envelope) / pixelsPerCell,
		y:
			from.y +
			dy * blend +
			(distance ? (dx / distance) * arc : 0) +
			(driftY * envelope) / pixelsPerCell,
	};
};
