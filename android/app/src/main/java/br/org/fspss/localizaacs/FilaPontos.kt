package br.org.fspss.localizaacs

import android.content.ContentValues
import android.content.Context
import android.database.DatabaseUtils
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import android.location.Location
import org.json.JSONArray
import org.json.JSONObject

/**
 * Fila local de posições e eventos. Tudo entra aqui primeiro e só sai depois
 * que o servidor confirmou o recebimento: nada se perde em área sem sinal.
 * Cada ponto guarda se foi capturado SEM internet, para o painel mostrar.
 */
class FilaPontos private constructor(ctx: Context) :
    SQLiteOpenHelper(ctx.applicationContext, "fila.db", null, 2) {

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL(
            """CREATE TABLE pontos (
                id  INTEGER PRIMARY KEY AUTOINCREMENT,
                t   INTEGER NOT NULL,
                lat REAL NOT NULL,
                lng REAL NOT NULL,
                acc REAL, alt REAL, vel REAL, dir REAL,
                sem_internet INTEGER NOT NULL DEFAULT 0
            )"""
        )
        criarEventos(db)
    }

    override fun onUpgrade(db: SQLiteDatabase, antiga: Int, nova: Int) {
        if (antiga < 2) {
            db.execSQL("ALTER TABLE pontos ADD COLUMN sem_internet INTEGER NOT NULL DEFAULT 0")
            criarEventos(db)
        }
    }

    private fun criarEventos(db: SQLiteDatabase) {
        db.execSQL(
            """CREATE TABLE IF NOT EXISTS eventos (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                t INTEGER NOT NULL,
                tipo TEXT NOT NULL,
                detalhe TEXT
            )"""
        )
    }

    // ------------------------------------------------------------ pontos

    fun adicionar(l: Location, semInternet: Boolean) {
        val v = ContentValues().apply {
            put("t", l.time)
            put("lat", l.latitude)
            put("lng", l.longitude)
            if (l.hasAccuracy()) put("acc", l.accuracy)
            if (l.hasAltitude()) put("alt", l.altitude)
            if (l.hasSpeed()) put("vel", l.speed)
            if (l.hasBearing()) put("dir", l.bearing)
            put("sem_internet", if (semInternet) 1 else 0)
        }
        writableDatabase.insert("pontos", null, v)
    }

    class Lote(val itens: JSONArray, val ultimoId: Long, val cheio: Boolean)

    fun lote(max: Int = 300): Lote {
        val arr = JSONArray()
        var ultimo = 0L
        readableDatabase.rawQuery(
            "SELECT id, t, lat, lng, acc, alt, vel, dir, sem_internet FROM pontos ORDER BY id LIMIT ?",
            arrayOf(max.toString()),
        ).use { c ->
            while (c.moveToNext()) {
                ultimo = c.getLong(0)
                val o = JSONObject()
                    .put("t", c.getLong(1))
                    .put("lat", c.getDouble(2))
                    .put("lng", c.getDouble(3))
                if (!c.isNull(4)) o.put("acc", c.getDouble(4))
                if (!c.isNull(5)) o.put("alt", c.getDouble(5))
                if (!c.isNull(6)) o.put("vel", c.getDouble(6))
                if (!c.isNull(7)) o.put("dir", c.getDouble(7))
                if (c.getInt(8) == 1) o.put("off", true)
                arr.put(o)
            }
        }
        return Lote(arr, ultimo, arr.length() >= max)
    }

    fun removerAte(id: Long) {
        if (id > 0) writableDatabase.delete("pontos", "id <= ?", arrayOf(id.toString()))
    }

    fun total(): Long = DatabaseUtils.queryNumEntries(readableDatabase, "pontos")

    fun totalSemInternet(): Long =
        DatabaseUtils.queryNumEntries(readableDatabase, "pontos", "sem_internet = 1", null)

    // ------------------------------------------------------------ eventos

    /** gps_desligado, gps_ligado, sem_internet, internet_voltou, permissao_removida, app_iniciado */
    fun evento(tipo: String, detalhe: String? = null, quando: Long = System.currentTimeMillis()) {
        writableDatabase.insert("eventos", null, ContentValues().apply {
            put("t", quando)
            put("tipo", tipo)
            if (detalhe != null) put("detalhe", detalhe)
        })
    }

    fun loteEventos(max: Int = 200): Lote {
        val arr = JSONArray()
        var ultimo = 0L
        readableDatabase.rawQuery("SELECT id, t, tipo, detalhe FROM eventos ORDER BY id LIMIT ?", arrayOf(max.toString())).use { c ->
            while (c.moveToNext()) {
                ultimo = c.getLong(0)
                val o = JSONObject().put("t", c.getLong(1)).put("tipo", c.getString(2))
                if (!c.isNull(3)) o.put("detalhe", c.getString(3))
                arr.put(o)
            }
        }
        return Lote(arr, ultimo, arr.length() >= max)
    }

    fun removerEventosAte(id: Long) {
        if (id > 0) writableDatabase.delete("eventos", "id <= ?", arrayOf(id.toString()))
    }

    /** Evita crescer sem limite se o tablet ficar semanas sem internet. */
    fun descartarAntigos(dias: Int = 7) {
        val limite = (System.currentTimeMillis() - dias * 24L * 3600_000L).toString()
        writableDatabase.delete("pontos", "t < ?", arrayOf(limite))
        writableDatabase.delete("eventos", "t < ?", arrayOf(limite))
    }

    companion object {
        @Volatile private var instancia: FilaPontos? = null
        fun get(ctx: Context): FilaPontos =
            instancia ?: synchronized(this) { instancia ?: FilaPontos(ctx).also { instancia = it } }
    }
}
