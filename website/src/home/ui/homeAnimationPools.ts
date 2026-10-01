import { type EdgeEasterEggPool } from "./EdgeEasterEggPool";
import { wolfChaseAnimation } from "./WolfChase";
import { ghostPumpkinAnimation } from "./GhostPumpkin";
import { bearBeehiveAnimation } from "./BearBeehive";
import { livestockAnimation } from "./LivestockParade";
export const curiosityPool = [
	bearBeehiveAnimation,
] satisfies EdgeEasterEggPool.Props["animations"];
export const makingPool = [
	ghostPumpkinAnimation,
] satisfies EdgeEasterEggPool.Props["animations"];
export const authoringPool = [
	wolfChaseAnimation,
] satisfies EdgeEasterEggPool.Props["animations"];

export const arrivalPool = [
	livestockAnimation,
] satisfies EdgeEasterEggPool.Props["animations"];
