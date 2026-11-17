import { describe, expect, it } from "@effect/vitest";
import { CppErrorCode } from "~/game-worker-shadow/constant/CppErrorCode";
import { decodeCppMessageFn } from "~/game-worker-shadow/fn/decodeCppMessageFn";
import { encodeCppMessageFn } from "~/game-worker-shadow/fn/encodeCppMessageFn";
import { CppErrorSchema } from "~/game-worker-shadow/schema/CppErrorSchema";
import { NativeCommandReplySchema } from "~/game-worker-shadow/schema/NativeCommandReplySchema";

const genericBytesFn = (value: unknown) => {
	const encoded = encodeCppMessageFn(value);
	if (!encoded.ok) throw new Error(encoded.diagnostic);
	return encoded.value;
};
const readMessageFn = (bytes: Uint8Array) => {
	const decoded = decodeCppMessageFn(bytes);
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
		const codes = Object.values(CppErrorCode);
		expect(new Set(codes).size).toBe(codes.length);
		expect(
			codes.every((code) => Number.isInteger(code) && code > 0 && code <= 0xffffffff),
		).toBe(true);
		const error = {
			code: CppErrorCode.ConditionEvaluationError,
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
		expect(CppErrorSchema.parse(readMessageFn(genericBytesFn(error)))).toEqual({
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
		const rustError = {
			code: "invalid-runtime",
			message: "Rust diagnostic",
		};
		expect(
			NativeCommandReplySchema.parse({
				sequence: 7,
				identityCursor: Number.MAX_SAFE_INTEGER,
				events: [],
				outcome: {
					kind: "error",
					error: rustError,
				},
			}).outcome,
		).toEqual({
			kind: "error",
			error: rustError,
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
				code: String(CppErrorCode.ConditionEvaluationError),
			},
			{
				code: CppErrorCode.InvalidMessage,
				message: "",
			},
			{
				code: CppErrorCode.ConditionEvaluationError,
				domainTag: "ConditionEvaluationError",
			},
			{
				code: CppErrorCode.ConditionEvaluationError,
				domainData: {
					itemId: 3,
				},
			},
		]) {
			const value = readMessageFn(genericBytesFn(error));
			expect(CppErrorSchema.safeParse(value).success).toBe(false);
		}
	});
});
