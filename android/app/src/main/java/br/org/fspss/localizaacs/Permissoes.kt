package br.org.fspss.localizaacs

import android.Manifest
import android.app.NotificationManager
import android.content.Context
import android.content.pm.PackageManager
import android.location.LocationManager
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.core.content.ContextCompat

object Permissoes {
    private fun tem(ctx: Context, p: String) =
        ContextCompat.checkSelfPermission(ctx, p) == PackageManager.PERMISSION_GRANTED

    fun localizacaoPrecisa(ctx: Context) = tem(ctx, Manifest.permission.ACCESS_FINE_LOCATION)

    fun localizacaoSempre(ctx: Context) =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || tem(ctx, Manifest.permission.ACCESS_BACKGROUND_LOCATION)

    /** Mínimo para o serviço rodar. */
    fun localizacaoOk(ctx: Context) = localizacaoPrecisa(ctx) && localizacaoSempre(ctx)

    fun gpsLigado(ctx: Context): Boolean {
        val lm = ctx.getSystemService(LocationManager::class.java) ?: return false
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) lm.isLocationEnabled
        else lm.isProviderEnabled(LocationManager.GPS_PROVIDER)
    }

    fun notificacoes(ctx: Context) =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || tem(ctx, Manifest.permission.POST_NOTIFICATIONS)

    fun camera(ctx: Context) = tem(ctx, Manifest.permission.CAMERA)

    fun semRestricaoBateria(ctx: Context): Boolean {
        val pm = ctx.getSystemService(PowerManager::class.java) ?: return false
        return pm.isIgnoringBatteryOptimizations(ctx.packageName)
    }

    fun telaCheia(ctx: Context): Boolean {
        if (Build.VERSION.SDK_INT < 34) return true
        val nm = ctx.getSystemService(NotificationManager::class.java) ?: return false
        return nm.canUseFullScreenIntent()
    }

    fun sobreporApps(ctx: Context) = Settings.canDrawOverlays(ctx)

    /** "Instalar apps desconhecidos" liberado para o próprio app (necessário para se atualizar). */
    fun instalarAtualizacoes(ctx: Context) = ctx.packageManager.canRequestPackageInstalls()
}
