import { Effect, Exit, Option } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { Clipboard } from "~studio/clipboard/service/Clipboard";
import { useLayoutEffect, useRef, useState } from "react";

export namespace useCopyButtonController {
	export interface Props {
		readonly value: string;
	}

	export interface Output {
		readonly copied: boolean;
		readonly copyFn: () => Promise<void>;
		readonly error?: string;
	}
}

/** Owns clipboard feedback for one value; obsolete writes cannot settle into a successor. */
export const useCopyButtonController = ({
	value,
}: useCopyButtonController.Props): useCopyButtonController.Output => {
	const [result, setResultFn] = useState<AsyncResult.AsyncResult<void, unknown>>(
		AsyncResult.initial(),
	);
	const requestRef = useRef(0);
	const timeoutRef = useRef<number>(undefined);

	useLayoutEffect(() => {
		setResultFn(AsyncResult.initial());
		return () => {
			requestRef.current += 1;
			window.clearTimeout(timeoutRef.current);
		};
	}, [
		value,
	]);

	const copyFn = async () => {
		const request = ++requestRef.current;
		window.clearTimeout(timeoutRef.current);
		setResultFn(AsyncResult.initial(true));
		const exit = await RendererRuntime.runPromiseExit(
			Effect.gen(function* () {
				const clipboard = yield* Clipboard;
				yield* clipboard.writeTextFx(value);
			}),
		);
		if (request !== requestRef.current) return;
		setResultFn(AsyncResult.fromExit(exit));
		if (Exit.isSuccess(exit))
			timeoutRef.current = window.setTimeout(() => setResultFn(AsyncResult.initial()), 3_000);
	};
	let error: string | undefined;
	if (AsyncResult.isFailure(result)) {
		const exactFailure = readExactCauseFailureFn(result.cause);
		if (Option.isNone(exactFailure)) throw result.cause;
		error =
			exactFailure.value instanceof Error
				? exactFailure.value.message
				: String(exactFailure.value);
	}

	return {
		copied: AsyncResult.isSuccess(result),
		copyFn,
		error,
	};
};
