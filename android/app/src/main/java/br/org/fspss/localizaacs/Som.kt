package br.org.fspss.localizaacs

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.media.ToneGenerator
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager

/**
 * Toca um som em loop pelo canal de ALARME (que ignora o modo silencioso)
 * e vibra, se o aparelho tiver vibrador.
 */
class Som(private val ctx: Context) {
    private var player: MediaPlayer? = null
    private var tom: ToneGenerator? = null
    private var vibrador: Vibrator? = null
    private var volumeAnterior: Int? = null

    /** @param volumeMinimoPct sobe o volume de alarme até pelo menos essa % do máximo. */
    fun tocar(volumeMinimoPct: Int) {
        parar()
        ajustarVolume(volumeMinimoPct)

        val atributos = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build()

        val candidatos = listOfNotNull(
            RingtoneManager.getActualDefaultRingtoneUri(ctx, RingtoneManager.TYPE_ALARM),
            RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM),
            RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE),
            RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION),
        )
        for (uri in candidatos) {
            val mp = MediaPlayer()
            try {
                mp.setAudioAttributes(atributos)
                mp.setDataSource(ctx, uri)
                mp.isLooping = true
                mp.prepare()
                mp.start()
                player = mp
                break
            } catch (e: Exception) {
                mp.release()
            }
        }
        if (player == null) {
            // último recurso: tom gerado
            try {
                tom = ToneGenerator(AudioManager.STREAM_ALARM, ToneGenerator.MAX_VOLUME).also {
                    it.startTone(ToneGenerator.TONE_SUP_RINGTONE)
                }
            } catch (_: Exception) {
            }
        }

        try {
            vibrador = obterVibrador()?.takeIf { it.hasVibrator() }?.also {
                it.vibrate(VibrationEffect.createWaveform(longArrayOf(0, 800, 600), 0))
            }
        } catch (_: Exception) {
        }
    }

    fun parar() {
        player?.let {
            try { it.stop() } catch (_: Exception) {}
            it.release()
        }
        player = null
        tom?.let {
            try { it.stopTone() } catch (_: Exception) {}
            it.release()
        }
        tom = null
        try { vibrador?.cancel() } catch (_: Exception) {}
        vibrador = null
        restaurarVolume()
    }

    private fun ajustarVolume(minPct: Int) {
        val am = ctx.getSystemService(AudioManager::class.java) ?: return
        try {
            val max = am.getStreamMaxVolume(AudioManager.STREAM_ALARM)
            val atual = am.getStreamVolume(AudioManager.STREAM_ALARM)
            val alvo = (max * minPct + 99) / 100
            if (atual < alvo) {
                volumeAnterior = atual
                am.setStreamVolume(AudioManager.STREAM_ALARM, alvo, 0)
            }
        } catch (_: Exception) {
            volumeAnterior = null
        }
    }

    private fun restaurarVolume() {
        val anterior = volumeAnterior ?: return
        volumeAnterior = null
        try {
            ctx.getSystemService(AudioManager::class.java)
                ?.setStreamVolume(AudioManager.STREAM_ALARM, anterior, 0)
        } catch (_: Exception) {
        }
    }

    private fun obterVibrador(): Vibrator? =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            ctx.getSystemService(VibratorManager::class.java)?.defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            ctx.getSystemService(Vibrator::class.java)
        }
}

/** Som curto de aviso quando chega um pedido de foto (para sozinho ou ao tocar na tela). */
object AvisoFoto {
    private const val DURACAO_MS = 45_000L
    private val main = Handler(Looper.getMainLooper())
    private var som: Som? = null
    private val pararAuto = Runnable { pararAgora() }

    fun tocar(ctx: Context) {
        main.post {
            som?.parar()
            som = Som(ctx.applicationContext).also { it.tocar(volumeMinimoPct = 70) }
            main.removeCallbacks(pararAuto)
            main.postDelayed(pararAuto, DURACAO_MS)
        }
    }

    fun parar() {
        main.post { pararAgora() }
    }

    private fun pararAgora() {
        main.removeCallbacks(pararAuto)
        som?.parar()
        som = null
    }
}
