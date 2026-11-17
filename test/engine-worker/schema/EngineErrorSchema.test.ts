import { describe, expect, it } from "@effect/vitest";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { decodeEngineMessageFn } from "~/engine-worker/fn/decodeEngineMessageFn";
import { encodeEngineMessageFn } from "~/engine-worker/fn/encodeEngineMessageFn";
import { EngineErrorSchema } from "~/engine-worker/schema/EngineErrorSchema";
import { NativeCommandReplySchema } from "~/engine-worker/schema/NativeCommandReplySchema";

const genericBytesFn = (value: unknown) => {
	const encoded = encodeEngineMessageFn(value);
	if (!encoded.ok) throw new Error(encoded.diagnostic);
	return encoded.value;
};
const readMessageFn = (bytes: Uint8Array) => {
	const decoded = decodeEngineMessageFn(bytes);
	if (!decoded.ok) throw new Error(decoded.diagnostic);
	return decoded.value;
};
const commandErrorBytesFn = (error: unknown) => {
	const value = genericBytesFn(error).subarray(5);
	const bytes = new Uint8Array(27 + value.byteLength);
	const view = new DataView(bytes.buffer);
	view.setUint32(0, 0x32424b53, true);
	bytes[4] = 1;
	view.setFloat64(6, 7, true);
	view.setFloat64(14, Number.MAX_SAFE_INTEGER, true);
	bytes[26] = 1;
	bytes.set(value, 27);
	return bytes;
};

describe("C++ numeric wire errors", () => {
	it("preserves distinct numeric identities and deciding references in both message kinds", () => {
		const codes = Object.values(EngineErrorCode);
		expect(new Set(codes).size).toBe(codes.length);
		expect(
			codes.every((code) => Number.isInteger(code) && code > 0 && code <= 0xffffffff),
		).toBe(true);
		const error = {
			code: EngineErrorCode.ConditionEvaluationError,
			itemId: Number.MAX_SAFE_INTEGER,
			conditionUid: 0xffffffff,
			ruleSetUid: 30,
			ruleIndex: 0,
			hasHint: false,
			origin: {
				space: 3,
				position: {
					x: 0,
					y: 63,
				},
			},
		};
		expect(EngineErrorSchema.parse(readMessageFn(genericBytesFn(error)))).toEqual({
			...error,
			code: 0x00050005,
		});
		const reply = NativeCommandReplySchema.parse(readMessageFn(commandErrorBytesFn(error)));
		expect(reply).toEqual({
			sequence: 7,
			identityCursor: Number.MAX_SAFE_INTEGER,
			events: [],
			outcome: {
				kind: "error",
				error,
			},
		});
	});

	it("rejects unknown numeric identities and string or wrapped C++ error payloads", () => {
		for (const error of [
			{
				code: 0x00050014,
			},
			{
				code: 0x100010001,
			},
			{
				code: -1,
			},
			{
				code: 0x00050005 + 0.5,
			},
			{
				code: "ConditionEvaluationError",
			},
			{
				code: "admission-rejected",
			},
			{
				code: String(EngineErrorCode.ConditionEvaluationError),
			},
			{
				code: EngineErrorCode.InvalidMessage,
				message: "",
			},
			{
				code: EngineErrorCode.ConditionEvaluationError,
				domainTag: "ConditionEvaluationError",
			},
			{
				code: EngineErrorCode.ConditionEvaluationError,
				domainData: {
					itemId: 3,
				},
			},
		]) {
			const value = readMessageFn(genericBytesFn(error));
			expect(EngineErrorSchema.safeParse(value).success).toBe(false);
		}
	});
});
