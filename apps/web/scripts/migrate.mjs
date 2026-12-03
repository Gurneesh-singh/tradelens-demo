import { createClient } from "@libsql/client";
import { mkdir, readFile, readdir } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

const projectRoot = process.cwd();
const databaseUrl = process.env.DATABASE_URL ?? "file:./data/tradelens.db";

if (databaseUrl.startsWith("file:")) {
  const databasePath = databaseUrl.slice("file:".length);
  await mkdir(path.dirname(path.resolve(projectRoot, databasePath)), { recursive: true });
}

const client = createClient({ url: databaseUrl });

try {
  await client.executeMultiple("CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY NOT NULL, applied_at_utc TEXT NOT NULL);");
  const migrationDirectory = path.join(projectRoot, "migrations");
  const migrationNames = (await readdir(migrationDirectory)).filter((name) => name.endsWith(".sql")).sort();
  const appliedResult = await client.execute("SELECT name FROM _migrations");
  const applied = new Set(appliedResult.rows.map((row) => String(row.name)));

  for (const name of migrationNames) {
    if (applied.has(name)) {
      console.log(`Already applied: ${name}`);
      continue;
    }
    const sql = await readFile(path.join(migrationDirectory, name), "utf8");
    await client.executeMultiple(sql);
    await client.execute({ sql: "INSERT INTO _migrations (name, applied_at_utc) VALUES (?, ?)", args: [name, new Date().toISOString()] });
    console.log(`Applied: ${name}`);
  }
} finally {
  client.close();
}

