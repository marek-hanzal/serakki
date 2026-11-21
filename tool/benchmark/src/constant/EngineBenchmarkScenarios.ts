import type { EngineBenchmarkScenario } from "~benchmark/type/EngineBenchmarkScenario";

const roomsFn = (count: number, width: number, height: number, fill: number, activity: number) =>
	Array.from(
		{
			length: count,
		},
		() => ({
			width,
			height,
			fill,
			activity,
		}),
	);
const hubs = [
	...roomsFn(8, 17, 13, 0.8, 0.5),
	...roomsFn(24, 13, 11, 0.3, 0.25),
	...roomsFn(32, 9, 7, 0.15, 0.1),
];
const small = [
	...roomsFn(4, 17, 15, 0.8, 0.5),
	...roomsFn(8, 13, 11, 0.45, 0.35),
	...roomsFn(12, 11, 9, 0.35, 0.25),
	...roomsFn(16, 9, 7, 0.3, 0.25),
	...roomsFn(24, 7, 5, 0.2, 0.1),
];
const gameplay30 = {
	fill: 0.65,
	activity: 0.45,
	moversPerBoard: 4,
	fastOwnersPerBoard: 4,
	productionOwners: 30,
};
const gameplay100 = {
	...gameplay30,
	fastOwnersPerBoard: 8,
	productionOwners: 100,
};
const gameplay192 = {
	fill: 0.7,
	activity: 0.5,
	moversPerBoard: 12,
	fastOwnersPerBoard: 20,
	productionOwners: 150,
};

/** A fixed, seeded matrix; paired viewpoints keep identical authored worlds and initial identities. */
export const EngineBenchmarkScenarios: readonly EngineBenchmarkScenario[] = [
	{
		name: "dense-64",
		version: 1,
		current: 0,
		rooms: roomsFn(64, 17, 13, 0.8, 0.5),
	},
	{
		name: "eight-hubs",
		version: 1,
		current: 0,
		rooms: hubs,
	},
	{
		name: "eight-hubs-away",
		version: 1,
		current: 40,
		rooms: hubs,
	},
	{
		name: "five-hubs",
		version: 1,
		current: 0,
		rooms: [
			...roomsFn(5, 17, 13, 0.8, 0.5),
			...roomsFn(19, 13, 11, 0.35, 0.3),
			...roomsFn(40, 7, 5, 0.15, 0.1),
		],
	},
	{
		name: "small-world",
		version: 1,
		current: 0,
		rooms: small,
	},
	{
		name: "small-world-away",
		version: 1,
		current: 60,
		rooms: small,
	},
	{
		name: "dense-192",
		version: 1,
		current: 0,
		rooms: roomsFn(192, 17, 13, 0.8, 0.5),
	},
	{
		name: "gameplay-30",
		version: 1,
		current: 0,
		gameplay: gameplay30,
		rooms: [
			...roomsFn(4, 17, 17, gameplay30.fill, gameplay30.activity),
			...roomsFn(10, 13, 13, gameplay30.fill, gameplay30.activity),
			...roomsFn(12, 9, 9, gameplay30.fill, gameplay30.activity),
			...roomsFn(4, 7, 7, gameplay30.fill, gameplay30.activity),
		],
	},
	{
		name: "gameplay-100",
		version: 1,
		current: 0,
		gameplay: gameplay100,
		rooms: [
			...roomsFn(8, 17, 17, gameplay100.fill, gameplay100.activity),
			...roomsFn(32, 13, 13, gameplay100.fill, gameplay100.activity),
			...roomsFn(40, 11, 11, gameplay100.fill, gameplay100.activity),
			...roomsFn(20, 9, 9, gameplay100.fill, gameplay100.activity),
		],
	},
	{
		name: "gameplay-192",
		version: 1,
		current: 0,
		gameplay: gameplay192,
		rooms: [
			...roomsFn(16, 21, 21, gameplay192.fill, gameplay192.activity),
			...roomsFn(64, 17, 17, gameplay192.fill, gameplay192.activity),
			...roomsFn(112, 13, 13, gameplay192.fill, gameplay192.activity),
		],
	},
	...[
		8,
		16,
		32,
		64,
		96,
		128,
		192,
	].map((count) => ({
		name: `scale-${count.toString().padStart(3, "0")}`,
		version: 1,
		current: 0,
		rooms: roomsFn(count, 17, 13, 0.8, 0.5),
	})),
];
