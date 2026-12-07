package br.org.fspss.localizaacs

import org.json.JSONObject
import java.io.DataOutputStream
import java.io.File
import java.net.HttpURLConnection
import java.net.URL

/**
 * Chamadas HTTP do tablet. Sempre chamar fora da main thread.
 *  - envio periódico: função do banco tablet_sincronizar (não é cobrada por chamada);
 *    se ela ainda não existir no servidor, usa a Edge Function, como antes;
 *  - cadastro, fotos e status de pedido: Edge Function tablet-api.
 */
object Api {
    class ErroApi(val codigo: Int, mensagem: String) : Exception(mensagem)

    /** Até quando não tentar a função do banco (ex.: ainda não foi criada no servidor). */
    @Volatile private var bancoIndisponivelAte = 0L

    fun sincronizar(corpo: JSONObject, token: String): JSONObject {
        val base = BuildConfig.SUPABASE_URL
        val chave = BuildConfig.SUPABASE_PUBLISHABLE_KEY
        if (base.startsWith("https://") && chave.isNotBlank() && System.currentTimeMillis() >= bancoIndisponivelAte) {
            val (codigo, resposta) = postRpc(base, chave, "tablet_sincronizar",
                JSONObject().put("p_token", token).put("p_dados", corpo))
            if (codigo in 200..299) {
                if (resposta.optString("erro") == "nao_autorizado") throw ErroApi(401, "Tablet não autorizado.")
                if (resposta.optBoolean("ok")) return resposta
            }
            // função inexistente (404), chave recusada etc.: volta para a Edge Function por 30 min
            bancoIndisponivelAte = System.currentTimeMillis() + 30 * 60_000L
        }
        return postJson(corpo, token)
    }

    /**
     * Cadastro: função do banco tablet_registrar (com limite de tentativas por IP).
     * Se ela ainda não existir no servidor, usa a Edge Function.
     */
    fun registrar(codigo: String, versao: String, modelo: String): JSONObject {
        val base = BuildConfig.SUPABASE_URL
        val chave = BuildConfig.SUPABASE_PUBLISHABLE_KEY
        if (base.startsWith("https://") && chave.isNotBlank()) {
            val (http, r) = postRpc(base, chave, "tablet_registrar",
                JSONObject().put("p_codigo", codigo).put("p_versao", versao).put("p_modelo", modelo))
            if (http in 200..299) {
                if (r.has("erro")) throw ErroApi(400, r.optString("erro"))
                if (r.has("token")) return r
            }
        }
        return postJson(
            JSONObject().put("acao", "registrar").put("codigo", codigo).put("versao", versao).put("modelo", modelo),
            null,
        )
    }

    private fun postRpc(base: String, chave: String, funcao: String, corpo: JSONObject): Pair<Int, JSONObject> {
        val c = URL("${base.trimEnd('/')}/rest/v1/rpc/$funcao").openConnection() as HttpURLConnection
        c.requestMethod = "POST"
        c.connectTimeout = 15_000
        c.readTimeout = 30_000
        c.doOutput = true
        c.useCaches = false
        c.setRequestProperty("apikey", chave)
        c.setRequestProperty("Content-Type", "application/json; charset=utf-8")
        try {
            c.outputStream.use { it.write(corpo.toString().toByteArray(Charsets.UTF_8)) }
            val codigo = c.responseCode
            val stream = if (codigo in 200..299) c.inputStream else c.errorStream
            val texto = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
            val json = try { JSONObject(texto) } catch (e: Exception) { JSONObject() }
            return codigo to json
        } finally {
            c.disconnect()
        }
    }

    private fun abrir(token: String?): HttpURLConnection {
        val c = URL(BuildConfig.TABLET_API_URL).openConnection() as HttpURLConnection
        c.requestMethod = "POST"
        c.connectTimeout = 15_000
        c.readTimeout = 30_000
        c.doOutput = true
        c.useCaches = false
        if (token != null) c.setRequestProperty("x-tablet-token", token)
        return c
    }

    fun postJson(corpo: JSONObject, token: String?): JSONObject {
        val c = abrir(token)
        c.setRequestProperty("Content-Type", "application/json; charset=utf-8")
        try {
            c.outputStream.use { it.write(corpo.toString().toByteArray(Charsets.UTF_8)) }
            return ler(c)
        } finally {
            c.disconnect()
        }
    }

    fun postFoto(token: String, arquivo: File, campos: Map<String, String>): JSONObject {
        val limite = "----LocalizaACS${System.currentTimeMillis()}"
        val c = abrir(token)
        c.setRequestProperty("Content-Type", "multipart/form-data; boundary=$limite")
        c.setChunkedStreamingMode(64 * 1024)
        try {
            DataOutputStream(c.outputStream).use { out ->
                for ((k, v) in campos) {
                    out.writeBytes("--$limite\r\n")
                    out.writeBytes("Content-Disposition: form-data; name=\"$k\"\r\n\r\n")
                    out.write(v.toByteArray(Charsets.UTF_8))
                    out.writeBytes("\r\n")
                }
                out.writeBytes("--$limite\r\n")
                out.writeBytes("Content-Disposition: form-data; name=\"foto\"; filename=\"foto.jpg\"\r\n")
                out.writeBytes("Content-Type: image/jpeg\r\n\r\n")
                arquivo.inputStream().use { it.copyTo(out) }
                out.writeBytes("\r\n--$limite--\r\n")
            }
            return ler(c)
        } finally {
            c.disconnect()
        }
    }

    private fun ler(c: HttpURLConnection): JSONObject {
        val codigo = c.responseCode
        val stream = if (codigo in 200..299) c.inputStream else c.errorStream
        val texto = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
        val json = try { JSONObject(texto) } catch (e: Exception) { JSONObject() }
        if (codigo !in 200..299) throw ErroApi(codigo, json.optString("erro", "Erro HTTP $codigo"))
        return json
    }
}
