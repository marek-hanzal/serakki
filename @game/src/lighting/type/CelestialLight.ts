/** Two billboard-space direction/weight tuples, Sun then Moon; XYZ is weighted for handoff interpolation. */
export type CelestialLight = readonly [
	number,
	number,
	number,
	number,
	number,
	number,
	number,
	number,
];
