import { diagnosticsIncidentFn } from "~/application-backend/serverfn/diagnosticsIncidentFn";
import { Cause, Effect, Exit, Option } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { createHttpGameIncidentStorageFx } from "~/installed-game/fx/createHttpGameIncidentStorageFx";
import { type GameIncidentWriteSchema } from "~/game-incident/schema/GameIncidentWriteSchema";
vi.mock("~/application-backend/serverfn/diagnosticsIncidentFn", () => ({
	diagnosticsIncidentFn: vi.fn(),
}));

afterEach(() => vi.restoreAllMocks());
const incident: GameIncidentWriteSchema.Type = {
	gameJson: "{}",
	saveBytes: new Uint8Array([
		0,
		255,
		13,
	]),
	text: {
		incident: "incident",
		failure: "failure",
		history: "history",
		runtimeState: "state",
	},
};

it("preserves opaque incident bytes through native RPC and isolates its rejection from the original product failure", async () => {
	const transportFailure = new Error("Remote incident storage unavailable");
	const productFailure = new Error("Original product failure");
	let rejectFn = (_cause: unknown) => {};
	const pending = new Promise<void>((_resolve, reject) => {
		rejectFn = reject;
	});
	vi.mocked(diagnosticsIncidentFn).mockReturnValue(pending);
	const fetchFn = vi.fn<typeof fetch>(() =>
		Promise.reject(new Error("Unexpected request outside the mocked native function.")),
	);
	const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
	const storage = Effect.runSync(
		createHttpGameIncidentStorageFx({
			baseUrl: "https://data.serakki.test/api",
			clientId: "browser",
			readyFx: Effect.void,
			subscribeSessionReplacedFn: () => () => {},
			fetchFn,
		}),
	);
	const exit = Effect.runSyncExit(
		Effect.fail(productFailure).pipe(Effect.ensuring(storage.writeFx(incident))),
	);
	if (Exit.isSuccess(exit)) throw new Error("Expected product failure");
	expect(Cause.hasDies(exit.cause)).toBe(false);
	expect(Cause.findErrorOption(exit.cause)).toEqual(Option.some(productFailure));
	expect(diagnosticsIncidentFn).toHaveBeenCalledOnce();
	const sent = vi.mocked(diagnosticsIncidentFn).mock.calls[0]?.[0]?.data;
	expect(sent).toEqual(incident);
	expect(sent?.saveBytes).not.toBe(incident.saveBytes);
	rejectFn(transportFailure);
	await vi.waitFor(() =>
		expect(warning).toHaveBeenCalledWith(
			"Serakki could not write the latest game incident.",
			transportFailure,
		),
	);
});
