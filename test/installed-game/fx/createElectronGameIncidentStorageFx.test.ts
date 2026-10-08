import { Cause, Effect, Exit, Option } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { createElectronGameIncidentStorageFx } from "~/installed-game/fx/createElectronGameIncidentStorageFx";
import type { GameIncidentWrite } from "~electron/contract/incident/GameIncidentWrite";

afterEach(() => vi.restoreAllMocks());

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

	Effect.runSync(storage.writeFx(incident));
	expect(writeFn).toHaveBeenCalledWith(incident);
	rejectWriteFn(failure);
	await Promise.resolve();
	expect(warning).toHaveBeenCalledWith(
		"Serakki could not write the latest game incident.",
		failure,
	);
});

it.each([
	"getter",
	"write",
] as const)(
	"isolates synchronous native %s failure without replacing the product error",
	(boundary) => {
		const transportFailure = new Error("Native incident transport failed");
		const productFailure = new Error("Original product failure");
		const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);
		const storage = Effect.runSync(
			createElectronGameIncidentStorageFx(() => {
				if (boundary === "getter") throw transportFailure;
				return {
					writeFn: () => {
						throw transportFailure;
					},
				};
			}),
		);
		const exit = Effect.runSyncExit(
			Effect.fail(productFailure).pipe(Effect.ensuring(storage.writeFx(incident))),
		);
		expect(Exit.isFailure(exit)).toBe(true);
		if (Exit.isFailure(exit)) {
			expect(Cause.hasDies(exit.cause)).toBe(false);
			const error = Cause.findErrorOption(exit.cause);
			expect(Option.isSome(error)).toBe(true);
			if (Option.isSome(error)) expect(error.value).toBe(productFailure);
		}
		expect(warning).toHaveBeenCalledWith(
			"Serakki could not write the latest game incident.",
			transportFailure,
		);
	},
);
