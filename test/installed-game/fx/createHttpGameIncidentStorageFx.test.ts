import { Cause, Effect, Exit, Option } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { createHttpGameIncidentStorageFx } from "~/installed-game/fx/createHttpGameIncidentStorageFx";
import type { GameIncidentWriteSchema } from "~/game-incident/schema/GameIncidentWriteSchema";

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

it("sends opaque incident save bytes as a file and isolates a rejected HTTP request from the original product failure", async () => {
	const transportFailure = new Error("Remote incident storage unavailable");
	const productFailure = new Error("Original product failure");
	let rejectFn = (_cause: unknown) => {};
	const pending = new Promise<Response>((_resolve, reject) => {
		rejectFn = reject;
	});
	const fetchFn = vi.fn<typeof fetch>(() => pending);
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
	expect(fetchFn).toHaveBeenCalledOnce();
	const request = new Request(fetchFn.mock.calls[0]![0], fetchFn.mock.calls[0]![1]);
	const form = await request.formData();
	const save = form.get("save");
	if (!(save instanceof File)) throw new Error("Missing incident save file");
	expect(new Uint8Array(await save.arrayBuffer())).toEqual(incident.saveBytes);
	expect(JSON.parse(String(form.get("metadata")))).toEqual({
		gameJson: incident.gameJson,
		text: incident.text,
	});
	rejectFn(transportFailure);
	await vi.waitFor(() =>
		expect(warning).toHaveBeenCalledWith(
			"Serakki could not write the latest game incident.",
			transportFailure,
		),
	);
});
