import type { EngineBenchmarkScenario } from "~/serakki-utils/type/EngineBenchmarkScenario";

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
// These definition IDs collide through real global-instance identity at the 5 s / 100 ms policy.
const collidingHubUids = [
	"hub-23",
	"hub-32",
	"hub-78",
	"hub-96",
	"hub-106",
	"hub-188",
	"hub-193",
	"hub-218",
];
const small = [
	...roomsFn(4, 17, 15, 0.8, 0.5),
	...roomsFn(8, 13, 11, 0.45, 0.35),
	...roomsFn(12, 11, 9, 0.35, 0.25),
	...roomsFn(16, 9, 7, 0.3, 0.25),
	...roomsFn(24, 7, 5, 0.2, 0.1),
];

/** A fixed, seeded matrix; paired viewpoints keep identical authored worlds and initial identities. */
export const EngineBenchmarkScenarios: readonly EngineBenchmarkScenario[] = [
	{
		name: "dense-64",
		description: "64 dense 17×13 rooms; current dense room",
		current: 0,
		rooms: roomsFn(64, 17, 13, 0.8, 0.5),
	},
	{
		name: "eight-hubs",
		description: "8 dense hubs, 24 dungeons, 32 sparse areas; current hub",
		current: 0,
		rooms: hubs,
	},
	{
		name: "eight-hubs-away",
		description: "The same eight-hub world; current sparse area",
		current: 40,
		rooms: hubs,
	},
	{
		name: "eight-hubs-colliding",
		description: "Eight heavy background hubs share one hash slot; current sparse area",
		current: 40,
		collidingHubs: true,
		rooms: hubs.map((room, index) => ({
			...room,
			uid: collidingHubUids[index],
		})),
	},
	{
		name: "five-hubs",
		description: "5 dense hubs, 19 medium areas, 40 small areas; current hub",
		current: 0,
		rooms: [
			...roomsFn(5, 17, 13, 0.8, 0.5),
			...roomsFn(19, 13, 11, 0.35, 0.3),
			...roomsFn(40, 7, 5, 0.15, 0.1),
		],
	},
	{
		name: "small-world",
		description: "4×17×15, 8×13×11, 12×11×9, 16×9×7, 24×7×5; current large room",
		current: 0,
		rooms: small,
	},
	{
		name: "small-world-away",
		description: "The same mixed-size world; current 7×5 room",
		current: 60,
		rooms: small,
	},
	{
		name: "dense-192",
		description: "192 dense 17×13 rooms; reference extreme",
		current: 0,
		rooms: roomsFn(192, 17, 13, 0.8, 0.5),
	},
];
