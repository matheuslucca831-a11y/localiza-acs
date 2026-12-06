package br.org.fspss.localizaacs

import android.content.Context
import android.os.Handler
import android.os.Looper

/** Alarme remoto: toca no volume máximo até alguém parar (no tablet ou no painel). */
object Alarme {
    private const val DURACAO_MAX_MS = 3 * 60_000L

    private val main = Handler(Looper.getMainLooper())
    private var som: Som? = null
    private var app: Context? = null

    var comandoAtual: String? = null
        private set

    /** A tela do alarme se registra aqui para fechar quando o alarme parar. */
    var aoParar: (() -> Unit)? = null

    val tocando: Boolean get() = som != null

    private val pararAuto = Runnable { app?.let { parar(it, "Parou sozinho após 3 minutos") } }

    fun tocar(ctx: Context, comandoId: String) {
        main.post {
            val a = ctx.applicationContext
            app = a
            val anterior = comandoAtual
            if (anterior != null && anterior != comandoId) {
                Comandos.informar(a, anterior, "concluido", "Substituído por novo alarme")
            }
            som?.parar()
            som = Som(a).also { it.tocar(volumeMinimoPct = 100) }
            comandoAtual = comandoId
            Notificacoes.alarme(a, comandoId)
            main.removeCallbacks(pararAuto)
            main.postDelayed(pararAuto, DURACAO_MAX_MS)
        }
    }

    /**
     * @param motivo vai para o painel como detalhe do comando de alarme
     * @param comandoParar id do comando "parar_alarme", se veio do painel
     */
    fun parar(ctx: Context, motivo: String, comandoParar: String? = null) {
        main.post {
            val a = ctx.applicationContext
            main.removeCallbacks(pararAuto)
            som?.parar()
            som = null
            Notificacoes.cancelar(a, Notificacoes.ID_ALARME)
            comandoAtual?.let { Comandos.informar(a, it, "concluido", motivo) }
            if (comandoParar != null) {
                Comandos.informar(
                    a, comandoParar, "concluido",
                    if (comandoAtual == null) "O alarme já estava parado" else null,
                )
            }
            comandoAtual = null
            aoParar?.invoke()
        }
    }
}
