// Volcado de la base a texto comprimido y restauración. Una línea por documento, en EJSON canónico (conserva fechas,
// identificadores y tipos de número). La última línea lleva los conteos: sin ella, la copia está incompleta.
// No es una foto de un instante: lo que se escribe durante el volcado puede quedar o no en esa copia.
import "server-only";
import { Readable } from "node:stream";
import { createGzip, gunzipSync } from "node:zlib";
import { BSON, type Db, type Document } from "mongodb";
import { EXCLUIDAS } from "./config";

const { EJSON } = BSON;
export type Conteos = Record<string, number>;

export function volcar(db: Db): { datos: AsyncIterable<Buffer>; conteos: Conteos } {
  const conteos: Conteos = {};
  async function* lineas() {
    const colecciones = (await db.listCollections({ type: "collection" }, { nameOnly: true }).toArray())
      .map((c) => c.name).filter((n) => !n.startsWith("system.") && !EXCLUIDAS.includes(n)).sort();
    for (const c of colecciones) {
      conteos[c] = 0;
      for await (const d of db.collection(c).find({}, { batchSize: 1000 })) {
        conteos[c]++;
        yield `${EJSON.stringify({ c, d }, { relaxed: false })}\n`;
      }
    }
    yield `${JSON.stringify({ fin: true, conteos })}\n`;
  }
  const texto = Readable.from(lineas());
  const gzip = createGzip();
  // pipe() no propaga los errores: si falla la lectura de la base, falla la copia (no queda una a medias).
  texto.on("error", (e) => gzip.destroy(e));
  return { datos: texto.pipe(gzip), conteos };
}

/** Carga una copia ya descifrada en una base VACÍA. Nunca escribe sobre datos existentes. */
export async function restaurar(comprimido: Buffer, destino: Db): Promise<Conteos> {
  const existentes = await destino.listCollections({}, { nameOnly: true }).toArray();
  if (existentes.length) throw new Error(`La base "${destino.databaseName}" no está vacía. Restaura en una base nueva.`);
  const lineas = gunzipSync(comprimido).toString("utf8").trimEnd().split("\n");
  const fin = JSON.parse(lineas.pop() ?? "{}") as { fin?: boolean; conteos?: Conteos };
  if (!fin.fin || !fin.conteos) throw new Error("La copia está incompleta: no trae el cierre");

  const conteos: Conteos = {};
  let lote: Document[] = [];
  let actual = "";
  const guardar = async () => {
    if (lote.length) conteos[actual] = (conteos[actual] ?? 0) + (await destino.collection(actual).insertMany(lote)).insertedCount;
    lote = [];
  };
  for (const linea of lineas) {
    const { c, d } = EJSON.parse(linea, { relaxed: false }) as { c: string; d: Document };
    if (c !== actual || lote.length >= 500) await guardar();
    actual = c;
    lote.push(d);
  }
  await guardar();
  for (const [c, n] of Object.entries(fin.conteos)) {
    if ((conteos[c] ?? 0) !== n) throw new Error(`"${c}" quedó con ${conteos[c] ?? 0} documentos y la copia dice ${n}`);
  }
  return conteos;
}
