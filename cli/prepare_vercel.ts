import { unlink, copyFile, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

type Paths = Record<string, string>;

async function getPaths(tsconfig: string): Promise<Paths> {
	const content = await readFile(tsconfig, { encoding: 'utf-8' });

	// eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
	const p = JSON.parse(content);

	// eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
	const path = p.compilerOptions.paths as Record<string, string[]>;

	const result: Paths = {};

	for (const [p, ps] of Object.entries(path)) {
		if (ps.length != 1) {
			throw new Error('only one file per path is supported');
		}

		result[p] = ps[0];
	}

	return result;
}

async function generatePath(_name: string, _file: string, _paths: Paths): Promise<void> {
	/* 	await esbuild.build({
		entryPoints: [file],
		entryNames: name,
		bundle: true,
		sourcemap: false,
		minify: true,
		treeShaking: true,
		platform: 'node',
		packages: 'external',
		target: ['node24'],
		alias: paths,
		outdir: 'api',
		tsconfigRaw: `{
"extends": "./tsconfig.json",
"compilerOptions": {
		
	}
}`,
	}); */
}

async function main(): Promise<void> {
	process.env.EXPERIMENTAL_NODE_TYPESCRIPT_ERRORS = '1';

	const newTsconfig = './tsconfig.dev.template.json';

	if (!existsSync(newTsconfig)) {
		throw new Error('Invalid directory');
	}

	await unlink('./tsconfig.json');
	await copyFile(newTsconfig, './tsconfig.json');

	const pathTsconfig = './tsconfig.dev.vercel.json';

	const paths = await getPaths(pathTsconfig);

	await Promise.all(Object.entries(paths).map(([name, ps]) => generatePath(name, ps, paths)));
}

void main();
