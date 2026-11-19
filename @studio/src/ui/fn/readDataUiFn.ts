type DataUiValue = boolean | number | string | undefined;

export namespace readDataUiFn {
	export type State = Readonly<Record<string, DataUiValue>>;

	export type Output = {
		readonly "data-ui": string;
		readonly [key: `data-ui-${string}`]: DataUiValue;
	};

	export interface Props<State extends readDataUiFn.State> {
		readonly dataUi: string;
		readonly state: State;
	}
}

const toKebabCaseFn = (value: string) =>
	value.replaceAll(/[A-Z]/g, (character) => `-${character.toLowerCase()}`);

/** Projects one typed semantic state object into the shared data-ui attribute language. */
export const readDataUiFn = <const State extends readDataUiFn.State>({
	dataUi,
	state,
}: readDataUiFn.Props<State>): readDataUiFn.Output => {
	const attributes: readDataUiFn.Output = {
		"data-ui": dataUi,
	};
	for (const [key, value] of Object.entries(state)) {
		Reflect.set(attributes, `data-ui-${toKebabCaseFn(key)}`, value);
	}
	return attributes;
};
