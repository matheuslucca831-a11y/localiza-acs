package br.org.fspss.localizaacs

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build
import android.util.Log
import androidx.core.content.IntentCompat
import androidx.core.content.pm.PackageInfoCompat
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Atualização automática do app.
 *
 * A cada 3 h (e quando o usuário toca em "Procurar atualização") lê o
 * versao.json publicado pelo GitHub junto com o APK. Se a versão for maior,
 * baixa o APK e instala pelo PackageInstaller:
 *  - Android 12+: sem pedir nada ao usuário (o app está atualizando a si mesmo);
 *  - Android 8–11 ou se o sistema exigir: aparece "toque para instalar".
 */
object Atualizador {
    private const val TAG = "Atualizador"
    private const val INTERVALO_MS = 3 * 3600_000L
    private const val TAMANHO_MAX = 60L * 1024 * 1024

    private val exec = Executors.newSingleThreadExecutor()
    private val ocupado = AtomicBoolean(false)

    /** Chamado pelo serviço a cada ciclo; só verifica quando já passou o intervalo. */
    fun talvezVerificar(ctx: Context) {
        if (BuildConfig.ATUALIZACAO_URL.isBlank()) return
        if (System.currentTimeMillis() - Prefs(ctx).ultimaVerificacaoAtualizacao < INTERVALO_MS) return
        verificar(ctx)
    }

    fun verificar(ctx: Context) {
        val app = ctx.applicationContext
        if (BuildConfig.ATUALIZACAO_URL.isBlank()) return
        if (!ocupado.compareAndSet(false, true)) return
        exec.execute {
            val p = Prefs(app)
            try {
                p.ultimaVerificacaoAtualizacao = System.currentTimeMillis()
                p.statusAtualizacao = "Procurando atualização…"

                val info = JSONObject(baixarTexto(BuildConfig.ATUALIZACAO_URL))
                val codigo = info.getLong("versionCode")
                val nome = info.optString("versionName", codigo.toString())
                if (codigo <= BuildConfig.VERSION_CODE) {
                    p.statusAtualizacao = "App atualizado"
                    return@execute
                }
                if (Alarme.tocando) {
                    // não reinicia o app no meio de um alarme; tenta de novo em ~10 min
                    p.ultimaVerificacaoAtualizacao = System.currentTimeMillis() - INTERVALO_MS + 10 * 60_000L
                    p.statusAtualizacao = "Versão $nome disponível (aguardando o alarme parar)"
                    return@execute
                }

                p.statusAtualizacao = "Baixando a versão $nome…"
                val apk = File(app.cacheDir, "atualizacao.apk")
                baixarArquivo(info.getString("url"), apk)

                val pkg = app.packageManager.getPackageArchiveInfo(apk.path, 0)
                    ?: throw IllegalStateException("o arquivo baixado não é um APK válido")
                if (pkg.packageName != app.packageName) throw IllegalStateException("o APK é de outro app")
                if (PackageInfoCompat.getLongVersionCode(pkg) <= BuildConfig.VERSION_CODE) {
                    p.statusAtualizacao = "App atualizado"
                    return@execute
                }

                p.statusAtualizacao = "Instalando a versão $nome…"
                instalar(app, apk)
            } catch (e: Exception) {
                Log.w(TAG, "Falha na atualização", e)
                p.statusAtualizacao = "Não foi possível atualizar: ${e.message ?: e.javaClass.simpleName}"
            } finally {
                ocupado.set(false)
            }
        }
    }

    private fun abrir(url: String): HttpURLConnection =
        (URL(url).openConnection() as HttpURLConnection).apply {
            connectTimeout = 15_000
            readTimeout = 60_000
            instanceFollowRedirects = true
            useCaches = false
        }

    private fun baixarTexto(url: String): String {
        val c = abrir(url)
        try {
            if (c.responseCode == 404) throw IllegalStateException("nenhuma versão publicada")
            if (c.responseCode !in 200..299) throw IllegalStateException("HTTP ${c.responseCode}")
            return c.inputStream.bufferedReader().use { it.readText() }
        } finally {
            c.disconnect()
        }
    }

    private fun baixarArquivo(url: String, destino: File) {
        val c = abrir(url)
        try {
            if (c.responseCode !in 200..299) throw IllegalStateException("download falhou (HTTP ${c.responseCode})")
            val temp = File(destino.path + ".parcial")
            var total = 0L
            c.inputStream.use { entrada ->
                temp.outputStream().use { saida ->
                    val buf = ByteArray(64 * 1024)
                    while (true) {
                        val n = entrada.read(buf)
                        if (n < 0) break
                        total += n
                        if (total > TAMANHO_MAX) throw IllegalStateException("arquivo grande demais")
                        saida.write(buf, 0, n)
                    }
                }
            }
            if (!temp.renameTo(destino)) {
                temp.copyTo(destino, overwrite = true)
                temp.delete()
            }
        } finally {
            c.disconnect()
        }
    }

    private fun instalar(ctx: Context, apk: File) {
        val instalador = ctx.packageManager.packageInstaller
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
            setAppPackageName(ctx.packageName)
            setSize(apk.length())
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
            }
        }
        val id = instalador.createSession(params)
        instalador.openSession(id).use { sessao ->
            apk.inputStream().use { entrada ->
                sessao.openWrite("app.apk", 0, apk.length()).use { saida ->
                    entrada.copyTo(saida)
                    sessao.fsync(saida)
                }
            }
            val intent = Intent(ctx, AtualizacaoReceiver::class.java).setPackage(ctx.packageName)
            val flags = PendingIntent.FLAG_UPDATE_CURRENT or
                (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0)
            val aviso = PendingIntent.getBroadcast(ctx, id, intent, flags)
            sessao.commit(aviso.intentSender)
        }
    }
}

/** Recebe o resultado da instalação. Em caso de sucesso o app reinicia sozinho (MY_PACKAGE_REPLACED). */
class AtualizacaoReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        val p = Prefs(ctx)
        when (val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                val confirmar = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_INTENT, Intent::class.java) ?: return
                confirmar.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                p.statusAtualizacao = "Atualização pronta: toque na notificação para instalar"
                Notificacoes.atualizacao(ctx, confirmar)
            }
            PackageInstaller.STATUS_SUCCESS -> p.statusAtualizacao = "App atualizado"
            else -> {
                val msg = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE) ?: "código $status"
                p.statusAtualizacao = "A instalação falhou: $msg"
            }
        }
    }
}
