import type { z } from "zod";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { ConditionTestUids as U } from "~test/condition/support/conditionTestConfig";

type Condition = z.input<typeof ConditionSchema>;
type Node = Condition["root"];
interface Flags {
	readonly not?: boolean;
	readonly hint?: string;
}

const hint = "Hinted rule.";
const timeFn = (min: number, max: number, flags: Flags = {}): Node => ({
	type: "time",
	min,
	max,
	...flags,
});
const counterFn = (counterUid: number, min: number, flags: Flags = {}): Node => ({
	type: "counter",
	counterUid,
	min,
	...flags,
});
const groupFn = (uid: number, operator: "and" | "or", children: Node[], not = false): Node => ({
	type: "group",
	uid,
	title: `Group ${uid}`,
	operator,
	not,
	children,
});
const conditionFn = (uid: number, root: Node): Condition => ({
	uid,
	title: `Condition ${uid}`,
	root,
});

/** Evaluated at 21_615_000 game milliseconds with Counter 10 at 7; each Condition isolates one witness choice. */
export const witnessConditions = [
	conditionFn(
		300,
		groupFn(301, "and", [
			timeFn(36_000_000, 54_000_000, {
				not: true,
				hint,
			}),
			timeFn(0, 21_615_001, {
				hint,
			}),
		]),
	),
	conditionFn(
		302,
		groupFn(303, "and", [
			timeFn(0, 21_615_001, {
				hint,
			}),
			timeFn(0, 21_615_001, {
				not: true,
				hint,
			}),
		]),
	),
	conditionFn(
		304,
		groupFn(
			305,
			"or",
			[
				timeFn(0, 21_615_001),
				timeFn(36_000_000, 54_000_000, {
					hint,
				}),
			],
			true,
		),
	),
	conditionFn(
		306,
		groupFn(307, "and", [
			timeFn(21_615_000, 21_615_001, {
				not: true,
			}),
			groupFn(
				308,
				"or",
				[
					timeFn(21_615_000, 21_615_001),
					groupFn(309, "and", [
						timeFn(21_615_000, 21_615_001, {
							hint,
						}),
						timeFn(21_615_000, 21_615_001, {
							hint,
						}),
					]),
				],
				true,
			),
		]),
	),
	conditionFn(
		70,
		groupFn(71, "and", [
			counterFn(U.counter, 9),
			counterFn(U.counter, 8, {
				hint,
			}),
		]),
	),
];

/** Evaluated on an owner without Counters while the catalog declares Counters 10 and 11. */
export const missingCounterConditions = [
	conditionFn(
		312,
		groupFn(313, "or", [
			timeFn(0, 86_340_000),
			counterFn(U.counter, 0),
		]),
	),
	conditionFn(
		314,
		groupFn(
			315,
			"and",
			[
				counterFn(U.counter, 0),
			],
			true,
		),
	),
	conditionFn(316, {
		type: "has-counter",
		counterUid: U.counter,
		not: true,
	}),
	conditionFn(
		317,
		groupFn(318, "or", [
			{
				type: "has-counter",
				counterUid: U.counter,
				not: true,
			},
			counterFn(U.counter, 0),
		]),
	),
	conditionFn(
		319,
		groupFn(320, "or", [
			counterFn(U.counter, 1),
			counterFn(U.otherCounter, 1, {
				hint,
			}),
			counterFn(U.counter, 1, {
				hint,
			}),
		]),
	),
	conditionFn(
		40,
		groupFn(41, "or", [
			timeFn(0, 86_340_000),
			counterFn(U.counter, 0, {
				not: true,
			}),
			counterFn(U.otherCounter, 0, {
				hint,
			}),
		]),
	),
];
