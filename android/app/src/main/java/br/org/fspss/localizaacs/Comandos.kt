package br.org.fspss.localizaacs

import android.content.Context
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.Executors

/** Executa os comandos que chegam do painel e informa o resultado. */
object Comandos {
    private const val TAG = "Comandos"
    private val exec = Executors.newSingleThreadExecutor()

    fun executar(ctx: Context, lista: JSONArray?) {
        if (lista == null) return
        for (i in 0 until lista.length()) {
            val c = lista.optJSONObject(i) ?: continue
            val id = c.optString("id")
            if (id.isBlank()) continue
            when (c.optString("tipo")) {
                "alarme" -> Alarme.tocar(ctx, id)
                "parar_alarme" -> Alarme.parar(ctx, "Parado pelo painel", comandoParar = id)
                "foto" -> Notificacoes.pedirFoto(ctx, id)
                else -> informar(ctx, id, "recusado", "Comando desconhecido nesta versão do app")
            }
        }
    }

    fun informar(ctx: Context, comandoId: String, status: String, detalhe: String?) {
        val token = Prefs(ctx).token ?: return
        exec.execute {
            try {
                val corpo = JSONObject()
                    .put("acao", "status_comando")
                    .put("comando_id", comandoId)
                    .put("status", status)
                if (detalhe != null) corpo.put("detalhe", detalhe)
                Api.postJson(corpo, token)
            } catch (e: Exception) {
                Log.w(TAG, "Falha ao informar comando $comandoId", e)
            }
        }
    }
}
