package br.org.fspss.localizaacs

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Religa o rastreio quando o tablet liga ou o app é atualizado. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        when (intent.action) {
            Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED -> RastreioService.iniciar(ctx)
        }
    }
}
