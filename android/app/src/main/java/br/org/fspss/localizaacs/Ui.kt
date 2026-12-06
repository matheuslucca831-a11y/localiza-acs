package br.org.fspss.localizaacs

import android.app.Activity
import android.content.Context
import android.os.Build
import android.view.WindowManager
import android.widget.Button
import kotlin.math.roundToInt

fun Context.dp(v: Int): Int = (v * resources.displayMetrics.density).roundToInt()

fun Context.botao(texto: String, aoTocar: (Button) -> Unit): Button =
    Button(this).apply {
        text = texto
        isAllCaps = false
        textSize = 18f
        setOnClickListener { aoTocar(this) }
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
