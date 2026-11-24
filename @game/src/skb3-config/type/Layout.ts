/** Fixed positions of an authored configuration record and its nested records. */
export type Layout =
	| {
			readonly kind: "record";
			readonly fields: readonly Layout.Field[];
	  }
	| {
			readonly kind: "list";
			readonly element: Layout | undefined;
	  }
	| {
			readonly kind: "entries";
			readonly value: Layout;
	  }
	| {
			readonly kind: "keys";
	  }
	| {
			readonly kind: "variant";
			readonly common: readonly string[];
			readonly cases: Readonly<Record<string, readonly Layout.Field[]>>;
	  }
	| (() => Layout);

export namespace Layout {
	/** Names address the TS input. Only the value at each position crosses the wire. */
	export type Field =
		| string
		| readonly [
				name: string,
				layout: Layout,
		  ];
}
