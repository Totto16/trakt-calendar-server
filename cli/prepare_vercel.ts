import { unlink, copyFile, readFile, readdir, writeFile } from 'node:fs/promises';
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';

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

interface File {
	path: string;
	name: string;
}

async function getAllFilesRecursive(p: string): Promise<File[]> {
	const root = path.resolve(p);

	const content = await readdir(root, { recursive: true });

	return content
		.map((file: string): File => ({ path: path.join(root, file), name: file }))
		.filter((file: File): boolean => {
			const stat = statSync(file.path);
			return stat.isFile();
		})
		.filter((file: File): boolean => {
			return file.name.endsWith('.ts');
		});
}

function prefixFor(len: number): string {
	if (len == 0) {
		return './';
	}

	return '../'.repeat(len);
}

async function replacePathsInFile(file: File, paths: Paths): Promise<void> {
	let content = await readFile(file.path, { encoding: 'utf-8' });

	const prefix = prefixFor(file.name.split('/').length);

	for (const [p, rep] of Object.entries(paths)) {
		content = content.replaceAll(p, prefix + rep.replace('.ts', ''));
	}

	await writeFile(file.path, content);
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

	const allFiles = await Promise.all([getAllFilesRecursive('./api'), getAllFilesRecursive('./src')]);

	await Promise.all([...allFiles[0], ...allFiles[1]].map((file) => replacePathsInFile(file, paths)));
}

void main();
