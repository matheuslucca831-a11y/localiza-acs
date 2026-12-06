package br.org.fspss.localizaacs

import org.json.JSONObject
import java.io.DataOutputStream
import java.io.File
import java.net.HttpURLConnection
import java.net.URL

/** Chamadas HTTP para a Edge Function tablet-api. Sempre chamar fora da main thread. */
object Api {
    class ErroApi(val codigo: Int, mensagem: String) : Exception(mensagem)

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
