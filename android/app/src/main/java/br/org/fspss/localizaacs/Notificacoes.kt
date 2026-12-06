package br.org.fspss.localizaacs

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat

object Notificacoes {
    const val CANAL_RASTREIO = "rastreio"
    const val CANAL_FOTO = "pedido_foto"
    const val CANAL_ALARME = "alarme"
    const val CANAL_AVISOS = "avisos"
    const val CANAL_ALERTAS = "alertas"

    const val ID_RASTREIO = 1
    const val ID_FOTO = 2
    const val ID_ALARME = 3
    const val ID_AVISO = 4
    const val ID_ATUALIZACAO = 5
    const val ID_GPS = 6

    fun criarCanais(ctx: Context) {
        val nm = ctx.getSystemService(NotificationManager::class.java) ?: return
        nm.createNotificationChannel(
            NotificationChannel(CANAL_RASTREIO, "Localização de trabalho", NotificationManager.IMPORTANCE_LOW).apply {
                description = "Aviso fixo enquanto o app está ativo"
                setShowBadge(false)
            }
        )
        // Os sons são tocados pelo próprio app (canal de alarme), por isso os canais são silenciosos
        nm.createNotificationChannel(
            NotificationChannel(CANAL_FOTO, "Pedidos de foto", NotificationManager.IMPORTANCE_HIGH).apply {
                setSound(null, null)
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            }
        )
        nm.createNotificationChannel(
            NotificationChannel(CANAL_ALARME, "Alarme remoto", NotificationManager.IMPORTANCE_HIGH).apply {
                setSound(null, null)
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            }
        )
        nm.createNotificationChannel(
            NotificationChannel(CANAL_AVISOS, "Avisos", NotificationManager.IMPORTANCE_DEFAULT)
        )
        nm.createNotificationChannel(
            NotificationChannel(CANAL_ALERTAS, "Localização desligada", NotificationManager.IMPORTANCE_HIGH).apply {
                description = "Aviso quando a localização é desligada durante o expediente"
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            }
        )
    }

    private fun abrirApp(ctx: Context): PendingIntent =
        PendingIntent.getActivity(
            ctx, 0,
            Intent(ctx, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

    fun rastreio(ctx: Context, dentro: Boolean, h: Horario): Notification =
        NotificationCompat.Builder(ctx, CANAL_RASTREIO)
            .setSmallIcon(android.R.drawable.ic_menu_mylocation)
            .setContentTitle(if (dentro) "Localização de trabalho ativa" else "Fora do expediente")
            .setContentText(
                if (dentro) "Enviando a localização a cada ${h.intervaloSeg} s durante o expediente."
                else "A localização não está sendo coletada agora."
            )
            .setOngoing(true)
            .setContentIntent(abrirApp(ctx))
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .build()

    fun pedirFoto(ctx: Context, comandoId: String) {
        val intent = Intent(ctx, FotoActivity::class.java)
            .putExtra(FotoActivity.EXTRA_COMANDO, comandoId)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        val pi = PendingIntent.getActivity(
            ctx, ID_FOTO, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val n = NotificationCompat.Builder(ctx, CANAL_FOTO)
            .setSmallIcon(android.R.drawable.ic_menu_camera)
            .setContentTitle("A coordenação pediu uma foto")
            .setContentText("Toque aqui para abrir a câmera.")
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setContentIntent(pi)
            .setFullScreenIntent(pi, true)
            .setOngoing(true)
            .setTimeoutAfter(10 * 60_000L)
            .build()
        notificar(ctx, ID_FOTO, n)
        AvisoFoto.tocar(ctx)
        abrirPorCima(ctx, intent)
    }

    fun alarme(ctx: Context, comandoId: String) {
        val intent = Intent(ctx, AlarmeActivity::class.java)
            .putExtra(FotoActivity.EXTRA_COMANDO, comandoId)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        val pi = PendingIntent.getActivity(
            ctx, ID_ALARME, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val n = NotificationCompat.Builder(ctx, CANAL_ALARME)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle("ALARME — este tablet está tocando")
            .setContentText("Toque aqui para parar.")
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setContentIntent(pi)
            .setFullScreenIntent(pi, true)
            .setOngoing(true)
            .build()
        notificar(ctx, ID_ALARME, n)
        abrirPorCima(ctx, intent)
    }

    fun aviso(ctx: Context, titulo: String, texto: String) {
        val n = NotificationCompat.Builder(ctx, CANAL_AVISOS)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(titulo)
            .setContentText(texto)
            .setContentIntent(abrirApp(ctx))
            .setAutoCancel(true)
            .build()
        notificar(ctx, ID_AVISO, n)
    }

    /** Localização desligada no expediente: aviso fixo até religar. */
    fun ligarLocalizacao(ctx: Context) {
        val pi = PendingIntent.getActivity(
            ctx, ID_GPS,
            Intent(android.provider.Settings.ACTION_LOCATION_SOURCE_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val n = NotificationCompat.Builder(ctx, CANAL_ALERTAS)
            .setSmallIcon(android.R.drawable.ic_dialog_alert)
            .setContentTitle("A localização está desligada")
            .setContentText("Ligue a localização: o expediente está em andamento e a coordenação foi avisada.")
            .setStyle(NotificationCompat.BigTextStyle().bigText(
                "Ligue a localização: o expediente está em andamento e a coordenação foi avisada. Toque aqui para ligar."))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_ERROR)
            .setContentIntent(pi)
            .setOngoing(true)
            .build()
        notificar(ctx, ID_GPS, n)
    }

    /** Android pediu confirmação para instalar a atualização. */
    fun atualizacao(ctx: Context, confirmar: Intent) {
        val pi = PendingIntent.getActivity(
            ctx, ID_ATUALIZACAO, confirmar, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val n = NotificationCompat.Builder(ctx, CANAL_AVISOS)
            .setSmallIcon(android.R.drawable.stat_sys_download_done)
            .setContentTitle("Atualização do Localiza ACS")
            .setContentText("Toque para instalar a versão nova.")
            .setContentIntent(pi)
            .setAutoCancel(true)
            .build()
        notificar(ctx, ID_ATUALIZACAO, n)
    }

    fun cancelar(ctx: Context, id: Int) {
        NotificationManagerCompat.from(ctx).cancel(id)
    }

    /** Com a permissão "sobrepor a outros apps", a tela abre na hora, mesmo com o tablet em uso. */
    private fun abrirPorCima(ctx: Context, intent: Intent) {
        if (!Permissoes.sobreporApps(ctx)) return
        try {
            ctx.startActivity(intent)
        } catch (_: Exception) {
        }
    }

    @SuppressLint("MissingPermission")
    private fun notificar(ctx: Context, id: Int, n: Notification) {
        if (Permissoes.notificacoes(ctx)) NotificationManagerCompat.from(ctx).notify(id, n)
    }
}
