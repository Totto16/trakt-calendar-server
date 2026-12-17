function main(): void {
	if (!process.env.EXPERIMENTAL_NODE_TYPESCRIPT_ERRORS) {
		//TODO
		//throw new Error("We need the 'EXPERIMENTAL_NODE_TYPESCRIPT_ERRORS' env variable to be set");
	}

	process.env.EXPERIMENTAL_NODE_TYPESCRIPT_ERRORS = '1';
}

main();
