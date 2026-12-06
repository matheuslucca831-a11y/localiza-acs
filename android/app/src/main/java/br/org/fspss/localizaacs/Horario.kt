package br.org.fspss.localizaacs

import org.json.JSONObject
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZonedDateTime

/** Expediente em que a localização pode ser coletada (vem do servidor). */
data class Horario(
    val inicio: LocalTime,
    val fim: LocalTime,
    val dias: Set<Int>,       // 1 = segunda ... 7 = domingo
    val intervaloSeg: Int,
    val fuso: ZoneId,
) {
    fun dentro(agora: ZonedDateTime = ZonedDateTime.now(fuso)): Boolean {
        val t = agora.withZoneSameInstant(fuso)
        val hora = t.toLocalTime()
        return t.dayOfWeek.value in dias && !hora.isBefore(inicio) && hora.isBefore(fim)
    }

    fun descricao(): String {
        val nomes = listOf("seg", "ter", "qua", "qui", "sex", "sáb", "dom")
        val d = dias.sorted().joinToString(", ") { nomes[(it - 1).coerceIn(0, 6)] }
        return "$d, das ${inicio.toString().take(5)} às ${fim.toString().take(5)} — a cada $intervaloSeg s"
    }

    companion object {
        val PADRAO = Horario(
            LocalTime.of(7, 0), LocalTime.of(17, 0), setOf(1, 2, 3, 4, 5), 30,
            ZoneId.of("America/Sao_Paulo"),
        )

        fun de(json: String?): Horario {
            if (json.isNullOrBlank()) return PADRAO
            return try {
                val o = JSONObject(json)
                val arr = o.getJSONArray("dias")
                val dias = (0 until arr.length()).map { arr.getInt(it) }.toSet()
                Horario(
                    inicio = LocalTime.parse(o.getString("hora_inicio")),
                    fim = LocalTime.parse(o.getString("hora_fim")),
                    dias = dias,
                    intervaloSeg = o.optInt("intervalo_seg", 30).coerceIn(10, 600),
                    fuso = ZoneId.of(o.optString("fuso", "America/Sao_Paulo")),
                )
            } catch (e: Exception) {
                PADRAO
            }
        }
    }
}
