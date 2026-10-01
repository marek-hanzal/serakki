import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { createElectronGameIncidentStorageFx } from "~/installed-game/fx/createElectronGameIncidentStorageFx";
import type { GameIncidentWrite } from "~electron/contract/incident/GameIncidentWrite";

afterEach(() => vi.restoreAllMocks());

it("starts incident persistence without joining it and isolates asynchronous transport rejection", async () => {
	const failure = new Error("incident disk unavailable");
	let rejectWriteFn: (cause: unknown) => void = () => {
		throw new Error("Missing pending write");
	};
	const pending = new Promise<void>((_resolve, reject) => {
		rejectWriteFn = reject;
	});
	const writeFn = vi.fn(() => pending);
	const readApiFn = vi.fn(() => ({
		writeFn,
	}));
	const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);
	const storage = Effect.runSync(createElectronGameIncidentStorageFx(readApiFn));
	expect(readApiFn).not.toHaveBeenCalled();
	const incident: GameIncidentWrite = {
		serapack: {
			packageId: "package:failed",
			contentHash: "a".repeat(64),
			source: "user",
		},
		saveBytes: new Uint8Array([
			1,
		]),
		text: {
			incident: "incident",
			failure: "failure",
			history: "history",
			runtimeState: "state",
		},
	};
	Effect.runSync(storage.writeFx(incident));
	expect(writeFn).toHaveBeenCalledWith(incident);
	rejectWriteFn(failure);
	await Promise.resolve();
	expect(warning).toHaveBeenCalledWith(
		"Serakki could not write the latest game incident.",
		failure,
	);
});
