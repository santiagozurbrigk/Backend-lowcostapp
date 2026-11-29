// Exporta TODA la base MySQL del sistema de PDFs (solo lectura).
// Se corre desde el Shell del servicio "Backend-lowcostapp" en Render, que ya tiene DB_HOST, DB_USER, etc.
// Uso: node /tmp/export-pdfs.mjs
import fs from 'fs';
import zlib from 'zlib';
import { createRequire } from 'module';
const require = createRequire(process.cwd() + '/');
const mysql = require('mysql2/promise');

const conn = await mysql.createConnection({
  host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: process.env.DB_NAME,
  dateStrings: true, supportBigNumbers: true, bigNumberStrings: true,
});
await conn.query('SET SESSION TRANSACTION READ ONLY');

const out = { exportedAt: new Date().toISOString(), database: process.env.DB_NAME, tables: {} };
const [tables] = await conn.query('SHOW TABLES');
for (const row of tables) {
  const t = Object.values(row)[0];
  const [[create]] = await conn.query(`SHOW CREATE TABLE \`${t}\``);
  const [rows] = await conn.query(`SELECT * FROM \`${t}\``);
  out.tables[t] = { schema: create['Create Table'], rows };
  console.log(`${t}: ${rows.length} filas`);
}
await conn.end();

const file = `/tmp/export-pdfs-${Date.now()}.json.gz`;
fs.writeFileSync(file, zlib.gzipSync(JSON.stringify(out)));
console.log(`\nArchivo generado: ${file} (${(fs.statSync(file).size / 1024).toFixed(0)} KB)`);

const { SUPA_URL, SUPA_KEY, SUPA_BUCKET } = process.env;
if (SUPA_URL && SUPA_KEY && SUPA_BUCKET) {
  const path = file.split('/').pop();
  const res = await fetch(`${SUPA_URL}/storage/v1/object/${SUPA_BUCKET}/${path}`, {
    method: 'POST',
    headers: { apikey: SUPA_KEY, Authorization: `Bearer ${SUPA_KEY}`, 'Content-Type': 'application/gzip' },
    body: fs.readFileSync(file),
  });
  console.log(res.ok ? `Subido a Supabase: ${SUPA_BUCKET}/${path}` : `Fallo la subida: ${res.status} ${await res.text()}`);
} else console.log('Sin datos de Supabase: no se sube el archivo.');
