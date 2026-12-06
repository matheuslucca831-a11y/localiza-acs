package br.org.fspss.localizaacs

import android.content.Context
import android.location.Location

/** Dados guardados no tablet. */
class Prefs(ctx: Context) {
    private val sp = ctx.applicationContext.getSharedPreferences("localiza_acs", Context.MODE_PRIVATE)

    var token: String?
        get() = sp.getString("token", null)
        set(v) = sp.edit().putString("token", v).apply()

    var nomeAcs: String?
        get() = sp.getString("nome_acs", null)
        set(v) = sp.edit().putString("nome_acs", v).apply()

    var unidade: String?
        get() = sp.getString("unidade", null)
        set(v) = sp.edit().putString("unidade", v).apply()

    var configJson: String?
        get() = sp.getString("config", null)
        set(v) = sp.edit().putString("config", v).apply()

    /** Momento (epoch ms) do último envio bem-sucedido. */
    var ultimoEnvioOk: Long
        get() = sp.getLong("ultimo_envio_ok", 0L)
        set(v) = sp.edit().putLong("ultimo_envio_ok", v).apply()

    var ultimoErro: String?
        get() = sp.getString("ultimo_erro", null)
        set(v) = sp.edit().putString("ultimo_erro", v).apply()

    var ultimaVerificacaoAtualizacao: Long
        get() = sp.getLong("atualizacao_verificada_em", 0L)
        set(v) = sp.edit().putLong("atualizacao_verificada_em", v).apply()

    var statusAtualizacao: String?
        get() = sp.getString("atualizacao_status", null)
        set(v) = sp.edit().putString("atualizacao_status", v).apply()

    val cadastrado: Boolean get() = token != null

    fun horario(): Horario = Horario.de(configJson)

    fun salvarUltimaPosicao(l: Location) {
        sp.edit()
            .putString("pos_lat", l.latitude.toString())
            .putString("pos_lng", l.longitude.toString())
            .putFloat("pos_acc", if (l.hasAccuracy()) l.accuracy else -1f)
            .putLong("pos_t", l.time)
            .apply()
    }

    /** lat, lng, precisão (m, -1 se desconhecida), epoch ms — ou null. */
    fun ultimaPosicao(): UltimaPosicao? {
        val lat = sp.getString("pos_lat", null)?.toDoubleOrNull() ?: return null
        val lng = sp.getString("pos_lng", null)?.toDoubleOrNull() ?: return null
        return UltimaPosicao(lat, lng, sp.getFloat("pos_acc", -1f), sp.getLong("pos_t", 0L))
    }

    fun descadastrar() {
        sp.edit().remove("token").remove("nome_acs").remove("unidade").apply()
    }

    data class UltimaPosicao(val lat: Double, val lng: Double, val precisao: Float, val quando: Long)
}
