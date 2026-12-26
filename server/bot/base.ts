// La memoria propia del bot: qué mensajes ya atendió, qué le falta mandar, quién tiene el turno y cuánto gastó de IA.
// Va en su propio archivo (DATA_DIR/bot/bot.db) y no en la base de avisos: así una copia de seguridad que se vuelve a
// poner no manda mensajes viejos otra vez, ni las copias llevan los textos de Telegram. Si se rompe, se arranca una nueva.
import { mkdirSync, renameSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const DIA = 86_400_000;
/** El turno dura esto si nadie lo renueva: si el servidor muere de golpe, el nuevo espera como mucho este tiempo. */
const TURNO_MS = 45_000;
const MAX_VECES = 3;

function abrir(archivo: string): DatabaseSync {
  const db = new DatabaseSync(archivo);
  db.exec(`PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS recibidos (id INTEGER PRIMARY KEY, fecha INTEGER NOT NULL, veces INTEGER NOT NULL DEFAULT 1, hecho INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS memoria (clave TEXT PRIMARY KEY, valor TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS turno (uno INTEGER PRIMARY KEY CHECK (uno = 1), dueno TEXT NOT NULL, hasta INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS gasto (dia TEXT NOT NULL, que TEXT NOT NULL, pedidos INTEGER NOT NULL DEFAULT 0, usd REAL NOT NULL DEFAULT 0, PRIMARY KEY (dia, que));
    CREATE TABLE IF NOT EXISTS salida (
      id INTEGER PRIMARY KEY AUTOINCREMENT, chat INTEGER NOT NULL, texto TEXT NOT NULL, botones TEXT NOT NULL DEFAULT '', clave TEXT UNIQUE,
      creado INTEGER NOT NULL, proximo INTEGER NOT NULL DEFAULT 0, tomado INTEGER NOT NULL DEFAULT 0, intentos INTEGER NOT NULL DEFAULT 0,
      estado TEXT NOT NULL DEFAULT 'espera' CHECK (estado IN ('espera','mandado','fallo')));
    CREATE INDEX IF NOT EXISTS salida_espera ON salida (estado, chat, id);`);
  return db;
}

export function abrirBase(dir: string, ahora: () => number = Date.now) {
  mkdirSync(dir, { recursive: true });
  const archivo = join(dir, "bot.db");
  let db: DatabaseSync;
  try {
    db = abrir(archivo);
  } catch (err) {
    // Archivo roto: se guarda aparte y se sigue con uno nuevo (los avisos y pedidos están en la otra base).
    console.error(new Date().toISOString(), "bot: su memoria estaba rota, empiezo una nueva:", err instanceof Error ? err.message : "error");
    for (const x of ["", "-wal", "-shm"]) try { renameSync(archivo + x, `${archivo}.rota${x}`); } catch { /* no estaba */ }
    db = abrir(archivo);
  }

  return {
    db,
    ahora,

    // ---------- Mensajes recibidos ----------
    /**
     * Anota un mensaje antes de atenderlo. false = ya se atendió (Telegram lo repite si se cortó la respuesta o se
     * reinició el servidor). Uno que quedó a medias se atiende de nuevo, hasta 3 veces: si siempre rompe, no traba al resto.
     */
    empezar(id: number): boolean {
      const f = db.prepare("SELECT veces, hecho FROM recibidos WHERE id = ?").get(id) as { veces: number; hecho: number } | undefined;
      if (!f) { db.prepare("INSERT INTO recibidos (id, fecha) VALUES (?, ?)").run(id, ahora()); return true; }
      if (f.hecho || f.veces >= MAX_VECES) return false;
      db.prepare("UPDATE recibidos SET veces = veces + 1 WHERE id = ?").run(id);
      return true;
    },
    terminar(id: number): void {
      db.prepare("UPDATE recibidos SET hecho = 1 WHERE id = ?").run(id);
    },
    /** Telegram guarda los mensajes 24 h y puede volver a numerar después de una semana: con 3 días alcanza. */
    limpiar(): void {
      db.prepare("DELETE FROM recibidos WHERE fecha < ?").run(ahora() - 3 * DIA);
      db.prepare("DELETE FROM salida WHERE estado <> 'espera' AND creado < ?").run(ahora() - 30 * DIA);
      db.prepare("DELETE FROM gasto WHERE dia < ?").run(new Date(ahora() - 90 * DIA).toISOString().slice(0, 10));
    },

    // ---------- Turno: si hay dos copias del servidor (un redeploy), atiende una sola ----------
    tomarTurno(dueno: string): boolean {
      return db.prepare(`INSERT INTO turno (uno, dueno, hasta) VALUES (1, ?, ?)
        ON CONFLICT (uno) DO UPDATE SET dueno = excluded.dueno, hasta = excluded.hasta WHERE turno.dueno = excluded.dueno OR turno.hasta < ?`).run(dueno, ahora() + TURNO_MS, ahora()).changes === 1;
    },
    soltarTurno(dueno: string): void {
      db.prepare("DELETE FROM turno WHERE dueno = ?").run(dueno);
    },

    // ---------- Datos sueltos ----------
    leer(clave: string): string {
      return (db.prepare("SELECT valor FROM memoria WHERE clave = ?").get(clave) as { valor: string } | undefined)?.valor ?? "";
    },
    anotar(clave: string, valor: string): void {
      db.prepare("INSERT INTO memoria (clave, valor) VALUES (?, ?) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor").run(clave, valor);
    },

    // ---------- Gasto de IA por día ----------
    sumarGasto(dia: string, que: string, pedidos: number, usd = 0): void {
      db.prepare("INSERT INTO gasto (dia, que, pedidos, usd) VALUES (?, ?, ?, ?) ON CONFLICT (dia, que) DO UPDATE SET pedidos = pedidos + excluded.pedidos, usd = usd + excluded.usd").run(dia, que, pedidos, usd);
    },
    gastoDe(dia: string, que = ""): { pedidos: number; usd: number } {
      const f = db.prepare("SELECT COALESCE(SUM(pedidos), 0) AS p, COALESCE(SUM(usd), 0) AS u FROM gasto WHERE dia = ? AND (? = '' OR que = ?)").get(dia, que, que) as { p: number; u: number };
      return { pedidos: Number(f.p), usd: Number(f.u) };
    },
  };
}
export type BaseBot = ReturnType<typeof abrirBase>;
