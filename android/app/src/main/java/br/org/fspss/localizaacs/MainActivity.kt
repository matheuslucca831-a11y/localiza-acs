package br.org.fspss.localizaacs

import android.Manifest
import android.content.ActivityNotFoundException
import android.content.Intent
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
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.Button
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Cadastro do tablet + lista de permissões + situação do rastreio. */
class MainActivity : AppCompatActivity() {

    private lateinit var prefs: Prefs
    private lateinit var conteudo: LinearLayout

    // partes da tela principal que o relógio atualiza
    private var cartaoStatus: LinearLayout? = null
    private var pontoStatus: View? = null
    private var tituloStatus: TextView? = null
    private var subStatus: TextView? = null
    private var listaSituacao: LinearLayout? = null
    private var mostrarTodasPermissoes = false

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
        WindowCompat.setDecorFitsSystemWindows(window, false)
        WindowCompat.getInsetsController(window, window.decorView).isAppearanceLightStatusBars = false

        val raiz = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Cor.FUNDO)
        }
        raiz.addView(cabecalho(), LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))

        conteudo = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), dp(16), dp(16), dp(28))
        }
        val rolagem = ScrollView(this).apply {
            isFillViewport = true
            clipToPadding = false
            addView(conteudo, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
        }
        rolagem.respeitarBarras(topo = false, base = true)
        raiz.addView(rolagem, LinearLayout.LayoutParams(MATCH_PARENT, 0, 1f))
        setContentView(raiz)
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
        conteudo.removeAllViews()
        cartaoStatus = null; pontoStatus = null; tituloStatus = null; subStatus = null; listaSituacao = null
        if (!prefs.cadastrado) telaCadastro() else telaPrincipal()
    }

    // ---------------------------------------------------------------- cabeçalho azul

    private fun cabecalho(): View {
        val barra = linha().apply {
            setBackgroundColor(Cor.AZUL)
            setPadding(dp(20), dp(18), dp(20), dp(22))
        }
        barra.respeitarBarras(topo = true, base = false)
        val logo = ImageView(this).apply {
            setImageDrawable(ContextCompat.getDrawable(this@MainActivity, R.drawable.ic_pin)!!.mutate().also { it.setTint(Cor.AZUL) })
            background = fundo(Cor.BRANCO, 14)
            setPadding(dp(9), dp(9), dp(9), dp(9))
        }
        barra.addView(logo, LinearLayout.LayoutParams(dp(44), dp(44)))
        val textos = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(14), 0, 0, 0)
        }
        textos.addView(texto("Localiza ACS", 21f, Cor.BRANCO, negrito = true))
        textos.addView(texto("TABLETS DOS ACS  |  FSPSS", 11.5f, 0xCCFFFFFF.toInt(), negrito = true).apply { letterSpacing = 0.06f })
        barra.addView(textos)
        return barra
    }

    // ---------------------------------------------------------------- cadastro

    private fun telaCadastro() {
        val c = cartao()
        c.addView(iconeEmCaixa(ContextCompat.getDrawable(this, R.drawable.ic_pin)!!, Cor.AZUL, Cor.AZUL_CLARO, 52))
        c.addView(espaco(14))
        c.addView(texto("Cadastrar este tablet", 22f, Cor.TINTA, negrito = true))
        c.addView(espaco(6))
        c.addView(texto("Digite o código de 6 caracteres que a coordenação vê no painel, em Tablets.", 16f, Cor.CINZA))
        c.addView(espaco(18))

        val campo = EditText(this).apply {
            hint = "K7M2QX"
            setHintTextColor(Cor.CINZA_CLARO)
            setTextColor(Cor.TINTA)
            textSize = 30f
            typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
            letterSpacing = 0.25f
            gravity = Gravity.CENTER
            background = fundo(Cor.FUNDO, 16, Cor.LINHA)
            setPadding(dp(16), dp(16), dp(16), dp(16))
            filters = arrayOf(InputFilter.AllCaps(), InputFilter.LengthFilter(6))
            inputType = InputType.TYPE_CLASS_TEXT or
                InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS or
                InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
            setOnFocusChangeListener { v, foco -> v.background = fundo(Cor.FUNDO, 16, if (foco) Cor.AZUL else Cor.LINHA) }
        }
        c.addView(campo, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))

        val msg = texto("", 15f, Cor.CINZA).apply { visibility = View.GONE; setPadding(0, dp(12), 0, 0) }
        c.addView(msg)
        c.addView(espaco(16))
        val btn = botao("Cadastrar tablet") { b -> cadastrar(campo.text.toString(), msg, b) }
        c.addView(btn, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))

        if (BuildConfig.TABLET_API_URL.contains("SEU-PROJETO")) {
            mensagem(msg, "Atenção: configure TABLET_API_URL no gradle.properties antes de gerar o APK.", Cor.VERMELHO)
        }
        conteudo.addView(c)
        conteudo.addView(rodape())
    }

    private fun mensagem(msg: TextView, s: String, cor: Int) {
        msg.text = s
        msg.setTextColor(cor)
        msg.visibility = View.VISIBLE
    }

    private fun cadastrar(codigo: String, msg: TextView, btn: Button) {
        if (codigo.trim().length != 6) return mensagem(msg, "O código tem 6 caracteres.", Cor.VERMELHO)
        btn.isEnabled = false
        mensagem(msg, "Cadastrando…", Cor.CINZA)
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
                    mensagem(msg, "Não deu certo: ${e.message ?: "sem conexão"}", Cor.VERMELHO)
                    btn.isEnabled = true
                }
            }
        }.start()
    }

    private fun textoOuNull(o: JSONObject, k: String): String? =
        if (o.isNull(k)) null else o.optString(k).takeIf { it.isNotBlank() }

    // ---------------------------------------------------------------- principal

    private fun telaPrincipal() {
        val h = prefs.horario()

        // quem é
        val ola = cartao()
        ola.addView(texto("Olá, ${prefs.nomeAcs?.substringBefore(' ') ?: "ACS"}", 24f, Cor.TINTA, negrito = true))
        prefs.unidade?.let { ola.addView(texto(it, 16f, Cor.CINZA).apply { setPadding(0, dp(2), 0, 0) }) }
        val selos = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(0, dp(4), 0, 0) }
        val chip = { v: View -> selos.addView(v, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { topMargin = dp(8) }) }
        chip(selo("Expediente: ${resumoExpediente(h)}", Cor.AZUL, Cor.AZUL_CLARO))
        if (DonoDoAparelho.ativo(this)) chip(selo("Modo protegido", Cor.VERDE, Cor.VERDE_CLARO))
        ola.addView(selos)
        adicionar(ola)

        // situação agora (cor muda com o estado)
        val st = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(18), dp(18), dp(18), dp(18))
        }
        pontoStatus = View(this)
        st.addView(pontoStatus, LinearLayout.LayoutParams(dp(14), dp(14)))
        val col = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(14), 0, 0, 0) }
        tituloStatus = texto("", 19f, Cor.TINTA, negrito = true)
        subStatus = texto("", 15f, Cor.GRAFITE)
        col.addView(tituloStatus); col.addView(subStatus)
        st.addView(col, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
        cartaoStatus = st
        adicionar(st)

        // permissões
        adicionar(cartaoPermissoes())

        // detalhes
        val sit = cartao()
        sit.addView(texto("Detalhes", 18f, Cor.TINTA, negrito = true))
        listaSituacao = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(0, dp(6), 0, 0) }
        sit.addView(listaSituacao)
        adicionar(sit)

        conteudo.addView(botao("Enviar localização agora") { RastreioService.iniciar(this, enviarAgora = true); Toast.makeText(this, "Enviando…", Toast.LENGTH_SHORT).show() },
            LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
        conteudo.addView(espaco(10))
        conteudo.addView(botao("Procurar atualização do app", Estilo.CONTORNO) { Atualizador.verificar(this) },
            LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
        conteudo.addView(rodape())

        RastreioService.iniciar(this)
        atualizarSituacao()
    }

    private class Permissao(val nome: String, val ok: Boolean, val obrigatoria: Boolean, val dica: String?, val acao: () -> Unit)

    private fun permissoes(): List<Permissao> {
        val l = mutableListOf<Permissao>()
        l += Permissao("Localização precisa", Permissoes.localizacaoPrecisa(this), true, null) {
            pedirPermissoes.launch(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION))
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            l += Permissao("Localização o tempo todo", Permissoes.localizacaoSempre(this), true,
                "Na tela que abrir, escolha \"Permitir o tempo todo\".") {
                if (!Permissoes.localizacaoPrecisa(this)) {
                    Toast.makeText(this, "Libere primeiro a localização precisa.", Toast.LENGTH_LONG).show()
                } else {
                    pedirPermissoes.launch(arrayOf(Manifest.permission.ACCESS_BACKGROUND_LOCATION))
                }
            }
        }
        l += Permissao("GPS do tablet ligado", Permissoes.gpsLigado(this), true, null) {
            abrirAjuste(Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS))
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            l += Permissao("Notificações", Permissoes.notificacoes(this), false, null) {
                pedirPermissoes.launch(arrayOf(Manifest.permission.POST_NOTIFICATIONS))
            }
        }
        l += Permissao("Câmera", Permissoes.camera(this), false, null) {
            pedirPermissoes.launch(arrayOf(Manifest.permission.CAMERA))
        }
        l += Permissao("Sem economia de bateria", Permissoes.semRestricaoBateria(this), false,
            "Sem isso o Android pode parar o app. Em tablets Samsung, coloque também em " +
                "Configurações > Bateria > \"Apps que nunca são suspensos\".") {
            abrirAjuste(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:$packageName")))
        }
        l += Permissao("Aparecer sobre outros apps", Permissoes.sobreporApps(this), false,
            "Para o pedido de foto e o alarme abrirem na hora, mesmo com o tablet em uso.") {
            abrirAjuste(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$packageName")))
        }
        if (Build.VERSION.SDK_INT >= 34) {
            l += Permissao("Notificação em tela cheia", Permissoes.telaCheia(this), false, null) {
                abrirAjuste(Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:$packageName")))
            }
        }
        l += Permissao("Instalar atualizações automáticas", Permissoes.instalarAtualizacoes(this), false,
            "Na tela que abrir, ative \"Permitir desta fonte\".") {
            abrirAjuste(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:$packageName")))
        }
        return l
    }

    private fun cartaoPermissoes(): View {
        val lista = permissoes()
        val faltam = lista.filter { !it.ok }
        val c = cartao()

        val topo = linha()
        topo.addView(texto("Permissões", 18f, Cor.TINTA, negrito = true), LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
        val okN = lista.size - faltam.size
        topo.addView(
            if (faltam.isEmpty()) selo("Tudo liberado", Cor.VERDE, Cor.VERDE_CLARO)
            else selo("$okN de ${lista.size}", if (faltam.any { it.obrigatoria }) Cor.VERMELHO else Cor.OCRE,
                if (faltam.any { it.obrigatoria }) Cor.VERMELHO_CLARO else Cor.OCRE_CLARO)
        )
        c.addView(topo)

        if (faltam.isEmpty()) {
            c.addView(texto("O app tem tudo o que precisa para funcionar em segundo plano.", 15f, Cor.CINZA).apply { setPadding(0, dp(6), 0, 0) })
        }
        val mostrar = if (mostrarTodasPermissoes) lista else faltam
        for (p in mostrar) c.addView(linhaPermissao(p))

        if (lista.size > faltam.size) {
            c.addView(texto(if (mostrarTodasPermissoes) "Esconder as liberadas" else "Ver todas as permissões", 15f, Cor.AZUL, negrito = true).apply {
                setPadding(0, dp(12), 0, dp(2))
                setOnClickListener { mostrarTodasPermissoes = !mostrarTodasPermissoes; montar() }
            })
        }
        return c
    }

    private fun linhaPermissao(p: Permissao): View {
        val bloco = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(0, dp(14), 0, 0) }
        val l = linha()
        val (marca, cor, fundoCor) = when {
            p.ok -> Triple("✓", Cor.VERDE, Cor.VERDE_CLARO)
            p.obrigatoria -> Triple("✕", Cor.VERMELHO, Cor.VERMELHO_CLARO)
            else -> Triple("!", Cor.OCRE, Cor.OCRE_CLARO)
        }
        l.addView(texto(marca, 15f, cor, negrito = true).apply {
            gravity = Gravity.CENTER
            background = circulo(fundoCor)
        }, LinearLayout.LayoutParams(dp(30), dp(30)))
        val col = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(12), 0, dp(8), 0) }
        col.addView(texto(p.nome, 16f, Cor.TINTA, negrito = !p.ok))
        if (!p.ok && p.obrigatoria) col.addView(texto("Obrigatória", 13f, Cor.VERMELHO))
        l.addView(col, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
        if (!p.ok) {
            l.addView(botao("Permitir") { p.acao() }.apply {
                textSize = 15f; minHeight = dp(42); minimumHeight = dp(42); setPadding(dp(18), dp(6), dp(18), dp(6))
            }, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT))
        }
        bloco.addView(l)
        if (p.dica != null && !p.ok) bloco.addView(texto(p.dica, 13.5f, Cor.CINZA).apply { setPadding(dp(42), dp(4), 0, 0) })
        return bloco
    }

    private fun atualizarSituacao() {
        val h = prefs.horario()
        val (titulo, sub, tom) = when {
            !Permissoes.localizacaoOk(this) -> Triple("Rastreio parado", "Falta liberar a permissão de localização.", Cor.VERMELHO)
            !Permissoes.gpsLigado(this) -> Triple("Localização desligada", "Ligue a localização do tablet.", Cor.VERMELHO)
            h.dentro() -> Triple("Em expediente", "A localização está sendo enviada a cada ${h.intervaloSeg} s.", Cor.VERDE)
            else -> Triple("Fora do expediente", "A localização está pausada. Nada é enviado agora.", Cor.CINZA)
        }
        val fundoCor = when (tom) { Cor.VERMELHO -> Cor.VERMELHO_CLARO; Cor.VERDE -> Cor.VERDE_CLARO; else -> Cor.BRANCO }
        cartaoStatus?.background = fundo(fundoCor, 20, if (tom == Cor.CINZA) Cor.LINHA else (tom and 0x40FFFFFF))
        pontoStatus?.background = circulo(tom)
        tituloStatus?.apply { text = titulo; setTextColor(if (tom == Cor.CINZA) Cor.TINTA else tom) }
        subStatus?.text = sub

        val lista = listaSituacao ?: return
        lista.removeAllViews()
        val fila = FilaPontos.get(this)
        val semNet = fila.totalSemInternet()
        val ok = prefs.ultimoEnvioOk
        infoLinha(lista, "Último envio", if (ok == 0L) "Nenhum ainda" else hora(ok))
        infoLinha(lista, "Aguardando envio", if (fila.total() == 0L) "Nenhum ponto" else
            "${fila.total()} pontos" + if (semNet > 0) " ($semNet sem internet)" else "")
        prefs.ultimaPosicao()?.let {
            val prec = if (it.precisao >= 0) " · ±%.0f m".format(Locale.US, it.precisao) else ""
            infoLinha(lista, "Última posição", hora(it.quando) + prec)
        }
        infoLinha(lista, "Modo protegido", if (DonoDoAparelho.ativo(this)) "Ativo" else "Não ativado")
        infoLinha(lista, "Versão do app", BuildConfig.VERSION_NAME + (prefs.statusAtualizacao?.let { " · $it" } ?: ""))
        prefs.ultimoErro?.let {
            lista.addView(texto("Último erro: $it", 13.5f, Cor.VERMELHO).apply {
                background = fundo(Cor.VERMELHO_CLARO, 12)
                setPadding(dp(12), dp(8), dp(12), dp(8))
            }, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { topMargin = dp(12) })
        }
    }

    private fun infoLinha(lista: LinearLayout, rotulo: String, valor: String) {
        val l = linha().apply { setPadding(0, dp(9), 0, dp(9)) }
        l.addView(texto(rotulo, 15f, Cor.CINZA), LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
        l.addView(texto(valor, 15f, Cor.TINTA, negrito = true).apply { gravity = Gravity.END },
            LinearLayout.LayoutParams(0, WRAP_CONTENT, 1.3f))
        if (lista.childCount > 0) lista.addView(View(this).apply { setBackgroundColor(Cor.LINHA) },
            LinearLayout.LayoutParams(MATCH_PARENT, dp(1)))
        lista.addView(l)
    }

    private fun rodape(): View = texto(
        "A localização só é coletada dentro do expediente. Fora dele, nada é enviado.\nFSPSS · São Sebastião",
        13f, Cor.CINZA_CLARO,
    ).apply {
        gravity = Gravity.CENTER
        setPadding(dp(12), dp(24), dp(12), 0)
    }

    private fun resumoExpediente(h: Horario): String {
        val nomes = listOf("Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom")
        val d = h.dias.sorted()
        val dias = when {
            d.isEmpty() -> "sem dias"
            d.size == 7 -> "todos os dias"
            d.size > 2 && d.zipWithNext().all { (a, b) -> b == a + 1 } -> "${nomes[d.first() - 1]} a ${nomes[d.last() - 1]}"
            else -> d.joinToString(", ") { nomes[(it - 1).coerceIn(0, 6)] }
        }
        return "$dias, ${h.inicio.toString().take(5)}–${h.fim.toString().take(5)}"
    }

    private fun hora(ms: Long) = SimpleDateFormat("HH:mm:ss", Locale("pt", "BR")).format(Date(ms))

    // ---------------------------------------------------------------- helpers

    private fun adicionar(v: View) {
        conteudo.addView(v, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { bottomMargin = dp(14) })
    }

    private fun abrirAjuste(i: Intent) {
        try {
            voltarDeAjuste.launch(i)
        } catch (e: ActivityNotFoundException) {
            voltarDeAjuste.launch(
                Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName"))
            )
        }
    }
}
