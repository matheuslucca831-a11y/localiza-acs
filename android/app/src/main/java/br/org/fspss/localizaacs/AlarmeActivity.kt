package br.org.fspss.localizaacs

import android.animation.ObjectAnimator
import android.animation.PropertyValuesHolder
import android.animation.ValueAnimator
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.view.Gravity
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat

/** Tela vermelha com sino pulsando e botão para parar o alarme. */
class AlarmeActivity : AppCompatActivity() {

    private var pulso: ObjectAnimator? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        acordarTela()

        val coluna = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            background = GradientDrawable(
                GradientDrawable.Orientation.TOP_BOTTOM,
                intArrayOf(0xFFD64545.toInt(), 0xFF9B1C1C.toInt()),
            )
            setPadding(dp(28), dp(28), dp(28), dp(28))
        }

        // sino dentro de um círculo que pulsa
        val caixa = FrameLayout(this)
        val halo = android.view.View(this).apply { background = circulo(Color.argb(60, 255, 255, 255)) }
        val sino = ImageView(this).apply {
            setImageDrawable(ContextCompat.getDrawable(this@AlarmeActivity, R.drawable.ic_sino)!!.mutate().also { it.setTint(0xFFB91C1C.toInt()) })
            background = circulo(Color.WHITE)
            setPadding(dp(30), dp(30), dp(30), dp(30))
        }
        caixa.addView(halo, FrameLayout.LayoutParams(dp(170), dp(170), Gravity.CENTER))
        caixa.addView(sino, FrameLayout.LayoutParams(dp(120), dp(120), Gravity.CENTER))
        coluna.addView(caixa, LinearLayout.LayoutParams(dp(170), dp(170)))
        pulso = ObjectAnimator.ofPropertyValuesHolder(
            halo,
            PropertyValuesHolder.ofFloat("scaleX", 0.75f, 1.1f),
            PropertyValuesHolder.ofFloat("scaleY", 0.75f, 1.1f),
            PropertyValuesHolder.ofFloat("alpha", 1f, 0.35f),
        ).apply {
            duration = 900
            repeatCount = ValueAnimator.INFINITE
            repeatMode = ValueAnimator.REVERSE
            start()
        }

        coluna.addView(texto("Alarme acionado", 40f, Color.WHITE, negrito = true).apply {
            gravity = Gravity.CENTER
            setPadding(0, dp(28), 0, 0)
        })
        coluna.addView(texto("A coordenação tocou o alarme deste tablet.", 20f, 0xE6FFFFFF.toInt()).apply {
            gravity = Gravity.CENTER
            setPadding(0, dp(10), 0, dp(36))
        })
        val btn = botao("Parar alarme", Estilo.BRANCO_VERMELHO) {
            Alarme.parar(this, "Parado no tablet")
            finish()
        }.apply {
            textSize = 24f
            minHeight = dp(72)
        }
        coluna.addView(btn, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply {
            leftMargin = dp(24); rightMargin = dp(24)
        })
        setContentView(coluna)

        Alarme.aoParar = { finish() }
    }

    override fun onResume() {
        super.onResume()
        if (!Alarme.tocando) finish()
    }

    override fun onDestroy() {
        pulso?.cancel()
        Alarme.aoParar = null
        super.onDestroy()
    }
}
