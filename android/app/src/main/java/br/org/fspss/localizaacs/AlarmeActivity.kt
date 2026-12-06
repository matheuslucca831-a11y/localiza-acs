package br.org.fspss.localizaacs

import android.graphics.Color
import android.graphics.Typeface
import android.os.Bundle
import android.view.Gravity
import android.widget.LinearLayout
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity

/** Tela vermelha com botão para parar o alarme. */
class AlarmeActivity : AppCompatActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        acordarTela()

        val coluna = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.rgb(183, 28, 28))
            setPadding(dp(24), dp(24), dp(24), dp(24))
        }
        coluna.addView(TextView(this).apply {
            text = "ALARME"
            textSize = 56f
            setTypeface(typeface, Typeface.BOLD)
            setTextColor(Color.WHITE)
            gravity = Gravity.CENTER
        })
        coluna.addView(TextView(this).apply {
            text = "A coordenação acionou o alarme deste tablet."
            textSize = 22f
            setTextColor(Color.WHITE)
            gravity = Gravity.CENTER
            setPadding(0, dp(16), 0, dp(32))
        })
        val btn = botao("PARAR ALARME") {
            Alarme.parar(this, "Parado no tablet")
            finish()
        }.apply {
            textSize = 26f
            setPadding(dp(32), dp(24), dp(32), dp(24))
        }
        coluna.addView(btn)
        setContentView(coluna)

        Alarme.aoParar = { finish() }
    }

    override fun onResume() {
        super.onResume()
        if (!Alarme.tocando) finish()
    }

    override fun onDestroy() {
        Alarme.aoParar = null
        super.onDestroy()
    }
}
