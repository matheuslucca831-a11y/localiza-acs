package br.org.fspss.localizaacs

import android.app.Activity
import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.graphics.drawable.StateListDrawable
import android.os.Build
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import kotlin.math.roundToInt

/** Cores do painel (padrão SIGER), para o app e o painel terem a mesma cara. */
object Cor {
    const val AZUL = 0xFF004AAD.toInt()
    const val AZUL_ESCURO = 0xFF003B8A.toInt()
    const val AZUL_CLARO = 0xFFEDF3FC.toInt()
    const val FUNDO = 0xFFF8FAFC.toInt()
    const val BRANCO = Color.WHITE
    const val LINHA = 0xFFE2E8F0.toInt()
    const val TINTA = 0xFF0F172A.toInt()
    const val GRAFITE = 0xFF334155.toInt()
    const val CINZA = 0xFF64748B.toInt()
    const val CINZA_CLARO = 0xFF94A3B8.toInt()
    const val VERDE = 0xFF046645.toInt()
    const val VERDE_CLARO = 0xFFE6F4EA.toInt()
    const val OCRE = 0xFFB7791F.toInt()
    const val OCRE_CLARO = 0xFFFEF3C7.toInt()
    const val VERMELHO = 0xFFC94A4A.toInt()
    const val VERMELHO_ESCURO = 0xFFA33636.toInt()
    const val VERMELHO_CLARO = 0xFFFDE8E8.toInt()
}

fun Context.dp(v: Int): Int = (v * resources.displayMetrics.density).roundToInt()
fun Context.dpf(v: Float): Float = v * resources.displayMetrics.density

/** Fundo arredondado, com borda opcional. */
fun Context.fundo(cor: Int, raioDp: Int = 16, borda: Int? = null): GradientDrawable =
    GradientDrawable().apply {
        setColor(cor)
        cornerRadius = dpf(raioDp.toFloat())
        if (borda != null) setStroke(dp(1), borda)
    }

fun Context.circulo(cor: Int): GradientDrawable =
    GradientDrawable().apply { shape = GradientDrawable.OVAL; setColor(cor) }

enum class Estilo { PRIMARIO, SUCESSO, PERIGO, CONTORNO, VIDRO, BRANCO_VERMELHO }

/** Botão em pílula, no estilo do painel. */
fun Context.botao(texto: String, estilo: Estilo = Estilo.PRIMARIO, aoTocar: (Button) -> Unit): Button =
    Button(this).apply {
        text = texto
        isAllCaps = false
        textSize = 17f
        typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
        stateListAnimator = null
        minHeight = dp(52)
        minimumHeight = dp(52)
        setPadding(dp(20), dp(12), dp(20), dp(12))
        val (fundoCor, textoCor, borda) = when (estilo) {
            Estilo.PRIMARIO -> Triple(Cor.AZUL, Cor.BRANCO, null)
            Estilo.SUCESSO -> Triple(Cor.VERDE, Cor.BRANCO, null)
            Estilo.PERIGO -> Triple(Cor.VERMELHO, Cor.BRANCO, null)
            Estilo.CONTORNO -> Triple(Cor.BRANCO, Cor.TINTA, Cor.LINHA)
            Estilo.VIDRO -> Triple(Color.argb(60, 255, 255, 255), Cor.BRANCO, Color.argb(110, 255, 255, 255))
            Estilo.BRANCO_VERMELHO -> Triple(Cor.BRANCO, Cor.VERMELHO_ESCURO, null)
        }
        val normal = fundo(fundoCor, 999, borda)
        val desligado = fundo(fundoCor, 999, borda).apply { alpha = 110 }
        val estados = StateListDrawable().apply {
            addState(intArrayOf(-android.R.attr.state_enabled), desligado)
            addState(intArrayOf(), normal)
        }
        val ondulacao = if (estilo == Estilo.CONTORNO || estilo == Estilo.BRANCO_VERMELHO) Color.argb(30, 0, 0, 0)
            else Color.argb(60, 255, 255, 255)
        background = RippleDrawable(ColorStateList.valueOf(ondulacao), estados, fundo(Color.BLACK, 999))
        setTextColor(ColorStateList(
            arrayOf(intArrayOf(-android.R.attr.state_enabled), intArrayOf()),
            intArrayOf(Color.argb(170, Color.red(textoCor), Color.green(textoCor), Color.blue(textoCor)), textoCor),
        ))
        setOnClickListener { aoTocar(this) }
    }

/** Texto com o tamanho, a cor e o peso dados. */
fun Context.texto(s: CharSequence, tamanho: Float = 16f, cor: Int = Cor.GRAFITE, negrito: Boolean = false): TextView =
    TextView(this).apply {
        text = s
        textSize = tamanho
        setTextColor(cor)
        if (negrito) typeface = Typeface.create("sans-serif", Typeface.BOLD)
        setLineSpacing(0f, 1.15f)
    }

/** Etiqueta em pílula (como os selos do painel). */
fun Context.selo(s: String, cor: Int, fundoCor: Int): TextView =
    texto(s, 13f, cor, negrito = true).apply {
        background = fundo(fundoCor, 999)
        setPadding(dp(10), dp(4), dp(10), dp(4))
    }

/** Cartão branco com borda fina. */
fun Context.cartao(): LinearLayout =
    LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        background = fundo(Cor.BRANCO, 20, Cor.LINHA)
        setPadding(dp(18), dp(18), dp(18), dp(18))
    }

fun Context.linha(): LinearLayout =
    LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
    }

/** Quadrado arredondado com um ícone dentro. */
fun Context.iconeEmCaixa(icone: Drawable, corIcone: Int, fundoCor: Int, tamanhoDp: Int = 44): View =
    android.widget.ImageView(this).apply {
        setImageDrawable(icone.mutate().also { it.setTint(corIcone) })
        background = fundo(fundoCor, 14)
        val p = dp(tamanhoDp) / 4
        setPadding(p, p, p, p)
        layoutParams = LinearLayout.LayoutParams(dp(tamanhoDp), dp(tamanhoDp))
    }

fun Context.espaco(altura: Int): View = View(this).apply { layoutParams = LinearLayout.LayoutParams(1, dp(altura)) }

/** Aplica as margens das barras do sistema (Android 15 desenha a tela por baixo delas). */
fun View.respeitarBarras(topo: Boolean = true, base: Boolean = true) {
    val e = paddingLeft; val t = paddingTop; val d = paddingRight; val b = paddingBottom
    ViewCompat.setOnApplyWindowInsetsListener(this) { v, ins ->
        val barras = ins.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
        v.setPadding(e + barras.left, t + if (topo) barras.top else 0, d + barras.right, b + if (base) barras.bottom else 0)
        ins
    }
}

/** Faz a tela acender e aparecer por cima da tela de bloqueio. */
fun Activity.acordarTela() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
        setShowWhenLocked(true)
        setTurnScreenOn(true)
    } else {
        @Suppress("DEPRECATION")
        window.addFlags(
            WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
        )
    }
    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
}
