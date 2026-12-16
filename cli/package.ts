import path from "node:path"
import { readFile, writeFile } from "node:fs/promises";

async function main(): Promise<void> {

    const rootDir = path.join(__dirname, "..");

    const packageJson = path.join(rootDir, "package.json")

    const packageContent = await readFile(packageJson, "utf-8")

    const package_: unknown = JSON.parse(packageContent)

    const packageFile = path.join(rootDir, "src", "package.ts")

    await writeFile(packageFile, `
export const packageInfo = ${JSON.stringify(package_)} as const;
    `)
}


void main()
