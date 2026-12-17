// build.ts
import esbuild from "esbuild";


async function main(): Promise<void> {
    const target = process.env.TARGET ?? "standalone";

    await esbuild.build({
        entryPoints: ["api/**", "src/utils/**", "src/services/**"],
        entryNames: '[dir]/[name]',
        bundle: true,
        sourcemap: false,
        minify: true,
        treeShaking: true,
        platform: "node",
        packages: "external",
        target: ['node24'],
        alias: {
            "@platform/db": `./src/platform/${target}/db.ts`,
            "@generated/prisma/client":
                "./src/generated/prisma/client.ts"
        },
        external: ["src/utils/*", "src/services/*"],
        outdir: "dist",
        tsconfig: `./tsconfig.dev.${target}.json`
    });

}

void main()
