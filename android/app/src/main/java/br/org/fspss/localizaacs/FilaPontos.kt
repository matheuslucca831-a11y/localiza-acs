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
 * Fila local de posições. Cada ponto entra aqui primeiro e só sai depois
 * que o servidor confirmou o recebimento — assim nada se perde em área sem sinal.
 */
class FilaPontos private constructor(ctx: Context) :
    SQLiteOpenHelper(ctx.applicationContext, "fila.db", null, 1) {

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL(
            """CREATE TABLE pontos (
                id  INTEGER PRIMARY KEY AUTOINCREMENT,
                t   INTEGER NOT NULL,
                lat REAL NOT NULL,
                lng REAL NOT NULL,
                acc REAL, alt REAL, vel REAL, dir REAL
            )"""
        )
    }

    override fun onUpgrade(db: SQLiteDatabase, old: Int, new: Int) {}

    fun adicionar(l: Location) {
        val v = ContentValues().apply {
            put("t", l.time)
            put("lat", l.latitude)
            put("lng", l.longitude)
            if (l.hasAccuracy()) put("acc", l.accuracy)
            if (l.hasAltitude()) put("alt", l.altitude)
            if (l.hasSpeed()) put("vel", l.speed)
            if (l.hasBearing()) put("dir", l.bearing)
        }
        writableDatabase.insert("pontos", null, v)
    }

    class Lote(val pontos: JSONArray, val ultimoId: Long, val cheio: Boolean)

    fun lote(max: Int = 300): Lote {
        val arr = JSONArray()
        var ultimo = 0L
        readableDatabase.rawQuery(
            "SELECT id, t, lat, lng, acc, alt, vel, dir FROM pontos ORDER BY id LIMIT ?",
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
                arr.put(o)
            }
        }
        return Lote(arr, ultimo, arr.length() >= max)
    }

    fun removerAte(id: Long) {
        if (id > 0) writableDatabase.delete("pontos", "id <= ?", arrayOf(id.toString()))
    }

    fun total(): Long = DatabaseUtils.queryNumEntries(readableDatabase, "pontos")

    /** Evita crescer sem limite se o tablet ficar semanas sem internet. */
    fun descartarAntigos(dias: Int = 7) {
        val limite = System.currentTimeMillis() - dias * 24L * 3600_000L
        writableDatabase.delete("pontos", "t < ?", arrayOf(limite.toString()))
    }

    companion object {
        @Volatile private var instancia: FilaPontos? = null
        fun get(ctx: Context): FilaPontos =
            instancia ?: synchronized(this) { instancia ?: FilaPontos(ctx).also { instancia = it } }
    }
}
