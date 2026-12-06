package br.org.fspss.localizaacs

import android.Manifest
import android.content.ActivityNotFoundException
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.text.InputFilter
import android.text.InputType
import android.view.Gravity
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Cadastro do tablet + lista de permissões + situação do rastreio. */
class MainActivity : AppCompatActivity() {

    private lateinit var prefs: Prefs
    private lateinit var raiz: LinearLayout
    private var txtSituacao: TextView? = null

    private val relogio = Handler(Looper.getMainLooper())
    private val tick = object : Runnable {
        override fun run() {
            atualizarSituacao()
            relogio.postDelayed(this, 2000)
        }
    }

    private val pedirPermissoes =
        registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { montar() }
    private val voltarDeAjuste =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { montar() }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        prefs = Prefs(this)
        Notificacoes.criarCanais(this)
        raiz = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(20), dp(20), dp(32))
        }
        setContentView(ScrollView(this).apply { addView(raiz) })
    }

    override fun onResume() {
        super.onResume()
        montar()
        relogio.post(tick)
    }

    override fun onPause() {
        relogio.removeCallbacks(tick)
        super.onPause()
    }

    private fun montar() {
        raiz.removeAllViews()
        txtSituacao = null
        if (!prefs.cadastrado) telaCadastro() else telaPrincipal()
    }

    // ---------------------------------------------------------------- cadastro

    private fun telaCadastro() {
        titulo("Localiza ACS")
        texto("Digite o código de 6 caracteres que aparece no painel do controlador.")

        val campo = EditText(this).apply {
            hint = "Ex.: K7M2QX"
            textSize = 30f
            gravity = Gravity.CENTER
            filters = arrayOf(InputFilter.AllCaps(), InputFilter.LengthFilter(6))
            inputType = InputType.TYPE_CLASS_TEXT or
                InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS or
                InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
        }
        raiz.addView(campo, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))

        val msg = texto("")
        val btn = botao("Cadastrar tablet") { b -> cadastrar(campo.text.toString(), msg, b) }
        raiz.addView(btn, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))

        if (BuildConfig.TABLET_API_URL.contains("SEU-PROJETO")) {
            msg.text = "Atenção: configure TABLET_API_URL no gradle.properties antes de gerar o APK."
            msg.setTextColor(Color.RED)
        }
    }

    private fun cadastrar(codigo: String, msg: TextView, btn: Button) {
        btn.isEnabled = false
        msg.setTextColor(Color.DKGRAY)
        msg.text = "Cadastrando…"
        Thread {
            try {
                val r = Api.postJson(
                    JSONObject()
                        .put("acao", "registrar")
                        .put("codigo", codigo.trim())
                        .put("versao", BuildConfig.VERSION_NAME)
                        .put("modelo", "${Build.MANUFACTURER} ${Build.MODEL}"),
                    null,
                )
                val t = r.getJSONObject("tablet")
                prefs.token = r.getString("token")
                prefs.nomeAcs = textoOuNull(t, "nome_acs")
                prefs.unidade = textoOuNull(t, "unidade")
                prefs.configJson = r.optJSONObject("config")?.toString()
                runOnUiThread { montar() }
            } catch (e: Exception) {
                runOnUiThread {
                    msg.setTextColor(Color.RED)
                    msg.text = "Não deu certo: ${e.message ?: "sem conexão"}"
                    btn.isEnabled = true
                }
            }
        }.start()
    }

    private fun textoOuNull(o: JSONObject, k: String): String? =
        if (o.isNull(k)) null else o.optString(k).takeIf { it.isNotBlank() }

    // ---------------------------------------------------------------- principal

    private fun telaPrincipal() {
        titulo("Tablet de ${prefs.nomeAcs ?: "ACS"}")
        prefs.unidade?.let { texto(it) }
        texto("Expediente: ${prefs.horario().descricao()}")
        texto(
            "A localização só é coletada dentro do expediente. Fora dele, nada é enviado.",
            pequeno = true,
        )

        secao("Permissões")
        item("Localização precisa", Permissoes.localizacaoPrecisa(this), obrigatorio = true) {
            pedirPermissoes.launch(
                arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)
            )
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            item(
                "Localização o tempo todo", Permissoes.localizacaoSempre(this), obrigatorio = true,
                dica = "Na tela que abrir, escolha \"Permitir o tempo todo\".",
            ) {
                if (!Permissoes.localizacaoPrecisa(this)) {
                    Toast.makeText(this, "Libere primeiro a localização precisa.", Toast.LENGTH_LONG).show()
                } else {
                    pedirPermissoes.launch(arrayOf(Manifest.permission.ACCESS_BACKGROUND_LOCATION))
                }
            }
        }
        item("GPS do tablet ligado", Permissoes.gpsLigado(this), obrigatorio = true) {
            abrirAjuste(Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS))
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            item("Notificações", Permissoes.notificacoes(this)) {
                pedirPermissoes.launch(arrayOf(Manifest.permission.POST_NOTIFICATIONS))
            }
        }
        item("Câmera", Permissoes.camera(this)) {
            pedirPermissoes.launch(arrayOf(Manifest.permission.CAMERA))
        }
        item(
            "Sem economia de bateria", Permissoes.semRestricaoBateria(this),
            dica = "Sem isso o Android pode parar o app. Em tablets Samsung, coloque também em " +
                "Configurações > Bateria > \"Apps que nunca são suspensos\".",
        ) {
            abrirAjuste(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:$packageName")))
        }
        item(
            "Aparecer sobre outros apps", Permissoes.sobreporApps(this),
            dica = "Para o pedido de foto e o alarme abrirem na hora, mesmo com o tablet em uso.",
        ) {
            abrirAjuste(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$packageName")))
        }
        if (Build.VERSION.SDK_INT >= 34) {
            item("Notificação em tela cheia", Permissoes.telaCheia(this)) {
                abrirAjuste(
                    Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:$packageName"))
                )
            }
        }

        item(
            "Instalar atualizações automáticas", Permissoes.instalarAtualizacoes(this),
            dica = "Na tela que abrir, ative \"Permitir desta fonte\".",
        ) {
            abrirAjuste(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:$packageName")))
        }

        secao("Situação")
        txtSituacao = texto("")
        raiz.addView(
            botao("Enviar agora") { RastreioService.iniciar(this, enviarAgora = true) },
            LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT),
        )
        raiz.addView(
            botao("Procurar atualização") { Atualizador.verificar(this) },
            LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT),
        )

        RastreioService.iniciar(this)
        atualizarSituacao()
    }

    private fun atualizarSituacao() {
        val t = txtSituacao ?: return
        val h = prefs.horario()
        val linhas = mutableListOf<String>()
        linhas += when {
            !Permissoes.localizacaoOk(this) -> "⛔ Rastreio parado: falta permissão de localização"
            !Permissoes.gpsLigado(this) -> "⛔ O GPS do tablet está desligado"
            h.dentro() -> "🟢 Expediente — coletando localização"
            else -> "⚪ Fora do expediente — localização pausada"
        }
        val fila = FilaPontos.get(this)
        val semNet = fila.totalSemInternet()
        linhas += "Pontos aguardando envio: ${fila.total()}" + if (semNet > 0) " ($semNet guardados sem internet)" else ""
        linhas += "Modo protegido: " + if (DonoDoAparelho.ativo(this)) "ativo (localização travada)" else "não ativado"
        val ok = prefs.ultimoEnvioOk
        linhas += "Último envio: " + if (ok == 0L) "nenhum ainda" else hora(ok)
        prefs.ultimoErro?.let { linhas += "Último erro: $it" }
        prefs.ultimaPosicao()?.let {
            val prec = if (it.precisao >= 0) " (±%.0f m)".format(Locale.US, it.precisao) else ""
            linhas += "Última posição: %.6f, %.6f%s às %s".format(Locale.US, it.lat, it.lng, prec, hora(it.quando))
        }
        linhas += "Versão do app: ${BuildConfig.VERSION_NAME}" +
            (prefs.statusAtualizacao?.let { " — $it" } ?: "")
        t.text = linhas.joinToString("\n")
    }

    private fun hora(ms: Long) = SimpleDateFormat("HH:mm:ss", Locale("pt", "BR")).format(Date(ms))

    // ---------------------------------------------------------------- helpers de tela

    private fun abrirAjuste(i: Intent) {
        try {
            voltarDeAjuste.launch(i)
        } catch (e: ActivityNotFoundException) {
            voltarDeAjuste.launch(
                Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName"))
            )
        }
    }

    private fun titulo(s: String) {
        raiz.addView(TextView(this).apply {
            text = s
            textSize = 26f
            setTypeface(typeface, Typeface.BOLD)
            setPadding(0, 0, 0, dp(8))
        })
    }

    private fun secao(s: String) {
        raiz.addView(TextView(this).apply {
            text = s
            textSize = 20f
            setTypeface(typeface, Typeface.BOLD)
            setPadding(0, dp(24), 0, dp(8))
        })
    }

    private fun texto(s: String, pequeno: Boolean = false): TextView {
        val tv = TextView(this).apply {
            text = s
            textSize = if (pequeno) 14f else 17f
            setTextColor(if (pequeno) Color.GRAY else Color.DKGRAY)
            setPadding(0, dp(4), 0, dp(4))
        }
        raiz.addView(tv)
        return tv
    }

    private fun item(
        nome: String,
        ok: Boolean,
        obrigatorio: Boolean = false,
        dica: String? = null,
        acao: () -> Unit,
    ) {
        val linha = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, dp(6), 0, dp(6))
        }
        val marca = if (ok) "✅" else if (obrigatorio) "❌" else "⚠️"
        linha.addView(
            TextView(this).apply {
                text = "$marca  $nome" + if (obrigatorio && !ok) " (obrigatório)" else ""
                textSize = 17f
            },
            LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f),
        )
        if (!ok) linha.addView(botao("Permitir") { acao() })
        raiz.addView(linha)
        if (dica != null && !ok) texto(dica, pequeno = true)
    }
}
