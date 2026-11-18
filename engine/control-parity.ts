import type { ParityBinding } from "./parity-engines";
import { Effect } from "effect";
import { OutcomeFixtureSchema, runOutcomeTracesFx, stepFn, type Operation } from "./outcome-parity";

/** Settings retain host permissions; scalar no-ops and refused writes compare exact cursors. */
export const runControlParityFx = Effect.fn("runControlParityFx")(function* (
	input: unknown,
	bindings: readonly ParityBinding[],
) {
	const fixture = OutcomeFixtureSchema.parse(input);
	const operations: Operation[] = [
		{
			op: "game.start",
			payload: {},
		},
		{
			op: "session.preferences",
			payload: {
				simpleMode: false,
				cheats: false,
			},
		},
		{
			op: "session.preferences",
			payload: {
				simpleMode: true,
				cheats: false,
			},
		},
		{
			op: "session.preferences",
			payload: {
				simpleMode: true,
				cheats: false,
			},
		},
		{
			op: "game.acknowledgeEntry",
			payload: {},
		},
		{
			op: "game.acknowledgeEntry",
			payload: {},
		},
		{
			op: "cheat.setWorldTime",
			payload: {
				time: 0,
			},
		},
		{
			op: "cheat.setSpeedUp",
			payload: {
				enabled: true,
			},
		},
		{
			op: "session.preferences",
			payload: {
				simpleMode: true,
				cheats: true,
			},
		},
		{
			op: "cheat.setWorldTime",
			payload: {
				time: 1439.9999,
			},
		},
		{
			op: "cheat.setWorldTime",
			payload: {
				time: 1439.9999,
			},
		},
		{
			op: "cheat.setWorldTime",
			payload: {
				time: 0,
			},
		},
		{
			op: "session.preferences",
			payload: {
				simpleMode: true,
				cheats: false,
			},
		},
		{
			op: "cheat.setWorldTime",
			payload: {
				time: 720,
			},
		},
		{
			op: "cheat.setSpeedUp",
			payload: {
				enabled: false,
			},
		},
		{
			op: "session.preferences",
			payload: {
				simpleMode: false,
				cheats: false,
			},
		},
	];
	return yield* runOutcomeTracesFx(
		[
			{
				name: "fresh-start-settings-noops-and-cheat-permission",
				fixture,
				fresh: true,
				steps: operations.map((operation, index) =>
					stepFn(
						operation,
						index === 6 || index === 13 ? "CheatModeDisabledError" : undefined,
					),
				),
			},
		],
		bindings,
	);
});
