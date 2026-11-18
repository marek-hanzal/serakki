import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { decodeSerakkiSaveFx } from "~/game-persistence/fx/decodeSerakkiSaveFx";
import { encodeSerakkiSaveFn } from "~/game-persistence/fn/encodeSerakkiSaveFn";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";

const checkpoint: CheckpointSchema.Type = {
	sequence: 0,
	identityCursor: 1,
	random: [
		1,
		2,
		3,
		4,
	],
	state: {
		cheats: {
			everEnabled: false,
			speedUpGameplay: false,
		},
		time: 1079.9625,
		currentSpace: 1,
		spaces: [
			{
				id: 1,
				ownerId: 0,
				creatingDef: 21,
				activeDef: 21,
			},
		],
		items: [],
		jobs: [],
	},
};
const writerMajor = SerakkiAppVersion.slice(0, SerakkiAppVersion.indexOf("."));
const encodeJsonFn = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));

describe("Serakki save codec", () => {
	it("round-trips directory and writer compatibility with canonical state", async () => {
		const bytes = encodeSerakkiSaveFn({
			version: "1.2",
			checkpoint,
		});
		await expect(Effect.runPromise(decodeSerakkiSaveFx(bytes))).resolves.toEqual({
			version: "1.2",
			serakki: SerakkiAppVersion,
			checkpoint,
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
						checkpoint,
					}),
				),
			),
		).resolves.toMatchObject({
			serakki,
			checkpoint,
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
						checkpoint,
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
			checkpoint,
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
