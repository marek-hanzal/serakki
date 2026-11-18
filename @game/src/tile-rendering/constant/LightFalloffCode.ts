import { LightFalloffProfiles } from "~/lighting/constant/LightFalloffProfiles";

const polynomialFn = (coefficients: readonly number[]): string => {
	let expression = "0.0";
	for (let index = coefficients.length - 1; index >= 0; index--)
		expression = `(${expression}*t+${coefficients[index].toFixed(1)})`;
	return expression;
};

/** Compile the same preset coefficients into each light consumer; no separately authored shader curves. */
export const LightFalloffCode = `fn lightFalloff(squared:f32,radius:f32,profile:f32)->f32 {
 if(squared>=radius*radius){return 0.0;}
 let t=sqrt(max(squared,0.0))/radius;
 switch i32(profile) {
 ${Object.values(LightFalloffProfiles)
		.map(
			(p) =>
				`case ${p.index}: {return max(0.0,${polynomialFn(p.coefficients)})${p.inverseSquare ? "/(1.0+squared)" : ""};}`,
		)
		.join("\n")}
 default: {return 0.0;}
 }
}`;
