import fs from "node:fs";
import solidPlugin from "@opentui/solid/bun-plugin";

const ARTIFACTS_DIR = "./build_artifacts";
fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });

interface BuildTarget {
	name: string;
	platform: NodeJS.Platform;
	arch: NodeJS.Architecture;
	target: Bun.Build.CompileTarget;
	outfile: string;
}

const BUILD_TARGETS: BuildTarget[] = [
	{
		name: "linux-amd64",
		platform: "linux",
		arch: "x64",
		target: "bun-linux-x64",
		outfile: `${ARTIFACTS_DIR}/tpaper-linux-amd64`,
	},
	{
		name: "linux-arm64",
		platform: "linux",
		arch: "arm64",
		target: "bun-linux-arm64",
		outfile: `${ARTIFACTS_DIR}/tpaper-linux-arm64`,
	},
	{
		name: "darwin-arm64",
		platform: "darwin",
		arch: "arm64",
		target: "bun-darwin-arm64",
		outfile: `${ARTIFACTS_DIR}/tpaper-darwin-arm64`,
	},
	{
		name: "darwin-amd64",
		platform: "darwin",
		arch: "x64",
		target: "bun-darwin-x64",
		outfile: `${ARTIFACTS_DIR}/tpaper-darwin-amd64`,
	},
	{
		name: "windows-amd64",
		platform: "win32",
		arch: "x64",
		target: "bun-windows-x64",
		outfile: `${ARTIFACTS_DIR}/tpaper-windows-amd64.exe`,
	},
	{
		name: "windows-arm64",
		platform: "win32",
		arch: "arm64",
		target: "bun-windows-arm64",
		outfile: `${ARTIFACTS_DIR}/tpaper-windows-arm64.exe`,
	},
];

const args = process.argv.slice(2);
const hasFlag = (flag: string) => args.includes(flag);
const getFlagValue = (flag: string): string | undefined => {
	const idx = args.indexOf(flag);
	if (idx === -1) return undefined;
	return args[idx + 1];
};

const aot = hasFlag("--aot") && !hasFlag("--no-aot");
const currentOnly = hasFlag("--current") || hasFlag("--native");
const trim = hasFlag("--trim");
const functionSource = !hasFlag("--no-function-source");
const requestedTarget = getFlagValue("--target");

const isHostTarget = (entry: BuildTarget) =>
	entry.platform === process.platform && entry.arch === process.arch;

let targets: BuildTarget[];
if (requestedTarget) {
	const match = BUILD_TARGETS.find(
		(entry) =>
			entry.name === requestedTarget || entry.target === requestedTarget,
	);
	if (!match) {
		console.error(`Unknown target: ${requestedTarget}`);
		console.error(
			`Available targets: ${BUILD_TARGETS.map((t) => t.name).join(", ")}`,
		);
		process.exit(1);
	}
	targets = [match];
} else if (currentOnly || aot) {
	const host = BUILD_TARGETS.find(isHostTarget);
	if (!host) {
		console.error(
			`Unsupported host platform/arch: ${process.platform}-${process.arch}`,
		);
		process.exit(1);
	}
	targets = [host];
} else {
	targets = BUILD_TARGETS;
}

if (aot && targets.some((entry) => !isHostTarget(entry))) {
	console.error(
		"Error: Bun 1.5 AOT compilation (--aot) only supports the current host platform.",
	);
	console.error(
		"Build on the target platform (e.g. via the CI runner matrix), or pass --no-aot to cross-compile.",
	);
	process.exit(1);
}

const VERSION = process.env.VERSION;

for (const entry of targets) {
	const isMusl = entry.target.includes("musl");
	const compile: Bun.Build.CompileBuildOptions = {
		outfile: entry.outfile,
		autoloadBunfig: false,
		aot,
		...(isHostTarget(entry) && aot ? {} : { target: entry.target }),
		...(trim ? { trim: true } : {}),
		...(aot && !functionSource ? { functionSource: false } : {}),
	};

	const result = await Bun.build({
		entrypoints: ["./src/index.tsx"],
		plugins: [solidPlugin],
		compile,
		define: {
			...(entry.target.includes("linux")
				? {
						"process.env.OPENTUI_LIBC": JSON.stringify(
							isMusl ? "musl" : "glibc",
						),
					}
				: {}),
			VERSION: JSON.stringify(VERSION ?? "dev-build"),
		},
	});

	if (!result.success) {
		for (const log of result.logs) console.error(log);
		process.exit(1);
	}

	const mode = aot ? "aot" : "jit";
	console.log(`built ${entry.outfile} (${entry.target}, ${mode})`);
}
