// build.ts
import esbuild from "esbuild";

const target = process.env.TARGET ?? "standalone";

await esbuild.build({
  entryPoints: ["src/index.ts"],
  bundle: true,
  platform: "node",
  alias: {
    "@db": target === "vercel"
      ? "./src/db/vercel.ts"
      : "./src/db/standalone.ts",
  },
  outdir: "dist",
});
