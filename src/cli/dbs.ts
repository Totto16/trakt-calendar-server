import path from "node:path"
import { getDb } from "../utils/db";
import { readdir, readFile } from "node:fs/promises";
import fs from "node:fs"
import dotenv from 'dotenv'


interface FileWithContent {
    needed: boolean
    content: string
}


type MigrationExistsType = {
    "when": "exists_type",
    "type": string
    "schema": string
}


type MigrationExistsColumn = {
    "when": "exists_column",
    "column": string,
    "type": string,
    "schema": string
}


type Migration = MigrationExistsType | MigrationExistsColumn

async function main(): Promise<void> {

    dotenv.config({ path: ['.env.local', '.env'] })

    const sqlDir = path.join(__dirname, "..", "..", "..", "src", "dbs");

    const sql = getDb();

    const files = (await readdir(sqlDir))
        .filter((file) => file.endsWith(".sql"))
        .sort();

    const contents: FileWithContent[] = await Promise.all(files.map(async (file): Promise<FileWithContent> => {
        const content = await readFile(
            path.join(sqlDir, file),
            "utf8"
        );

        const name = path.basename(file, path.extname(file))

        const migrationFile = path.join(sqlDir, `${name}.json`)

        let needed = true

        if (fs.existsSync(migrationFile)) {
            const c = await readFile(migrationFile, "utf-8")
            const migrationCondition: Migration = JSON.parse(c) as Migration

            switch (migrationCondition.when) {
                case "exists_type": {

                    const res = await sql`SELECT EXISTS (
    SELECT 1
    FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE t.typname = ${migrationCondition.type}
        AND n.nspname = ${migrationCondition.schema}
        AND t.typtype = 'e'
);`;

                    if (res.length != 1) {
                        throw new Error("Invalid exists query")
                    }

                    if (res[0].exists) {
                        needed = false;
                    }
                    break;
                }
                case "exists_column": {

                    const res = await sql`SELECT EXISTS (
    SELECT 1
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE table_name = ${migrationCondition.type}
        AND table_schema = ${migrationCondition.schema}
        AND column_name = ${migrationCondition.column}
);`;

                    if (res.length != 1) {
                        throw new Error("Invalid exists query")
                    }

                    if (res[0].exists) {
                        needed = false;
                    }
                    break;
                }
                default: {
                    throw new Error("Unhandled migration")
                }

            }


        }


        return { content, needed }

    }))


    await sql.transaction(contents.map((file: FileWithContent) => {
        if (!file.needed) {
            return sql`SELECT 1;`;
        }

        return sql.query(file.content)
    }
    ))

}



void main()
