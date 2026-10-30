import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { decodeSerakkiSaveFx } from "~/game-persistence/fx/decodeSerakkiSaveFx";
import { encodeSerakkiSaveFn } from "~/game-persistence/fn/encodeSerakkiSaveFn";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";

const state: StateSchema.Type = {
	cheats: {
		enabled: false,
		everEnabled: false,
		speedUpGameplay: false,
	},
	time: 1079.9625,
	currentSpace: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	spaceUidByInstance: {
		[readSpaceInstanceIdFn({
			spaceUid: "home",
		})]: "home",
	},
	items: [],
	jobs: [],
	jobQueue: [],
};
const writerMajor = SerakkiAppVersion.slice(0, SerakkiAppVersion.indexOf("."));
const encodeJsonFn = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));

describe("Serakki save codec", () => {
	it("round-trips directory and writer compatibility with canonical state", async () => {
		const bytes = encodeSerakkiSaveFn({
			version: "1.2",
			state,
		});
		await expect(Effect.runPromise(decodeSerakkiSaveFx(bytes))).resolves.toEqual({
			version: "1.2",
			serakki: SerakkiAppVersion,
			state,
		});
	});

	it.each([
		`${writerMajor}.0.0`,
		`${writerMajor}.999.999`,
	])("admits structurally current same-major writer %s", async (serakki) => {
		await expect(
			Effect.runPromise(
				decodeSerakkiSaveFx(
					encodeJsonFn({
						version: "1.2",
						serakki,
						state,
					}),
				),
			),
		).resolves.toMatchObject({
			serakki,
			state,
		});
	});

	it("rejects a different writer major with a typed incompatibility", async () => {
		const serakki = `${Number(writerMajor) + 1}.0.0`;
		await expect(
			Effect.runPromise(
				decodeSerakkiSaveFx(
					encodeJsonFn({
						version: "1.2",
						serakki,
						state,
					}),
				),
			),
		).rejects.toMatchObject({
			_tag: "SerakkiVersionIncompatibleError",
			artifact: "save",
			writerVersion: serakki,
		});
	});

	it("rejects a malformed writer envelope as a typed decode failure", async () => {
		const value = {
			version: "1.2",
			serakki: "invalid",
			state,
		};
		const result = await Effect.runPromise(
			Effect.result(decodeSerakkiSaveFx(encodeJsonFn(value))),
		);
		expect(result).toMatchObject({
			_tag: "Failure",
			failure: {
				_tag: "SerakkiSaveDecodeError",
			},
		});
	});
});
