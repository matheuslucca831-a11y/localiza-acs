package br.org.fspss.localizaacs

import android.Manifest
import android.app.admin.DeviceAdminReceiver
import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.os.Build
import android.os.UserManager
import android.util.Log

/** Receptor exigido pelo Android para o app poder ser "dono do aparelho" (device owner). */
class AdminReceiver : DeviceAdminReceiver()

/**
 * Modo protegido: só funciona quando o app foi instalado como dono do aparelho
 * (tablet resetado + comando adb, veja o LEIAME). Nesse modo o app:
 *  - mantém a localização sempre ligada e impede que o usuário a desligue;
 *  - bloqueia o modo avião e as configurações de rede móvel;
 *  - impede desinstalar o app e mudar data/hora (que adulteraria os horários dos pontos);
 *  - libera sozinho as permissões de localização, câmera e notificações.
 * Sem esse modo, nada disso é possível: o app só registra e avisa.
 */
object DonoDoAparelho {
    private const val TAG = "DonoDoAparelho"

    private fun dpm(ctx: Context) = ctx.getSystemService(DevicePolicyManager::class.java)
    private fun admin(ctx: Context) = ComponentName(ctx, AdminReceiver::class.java)

    fun ativo(ctx: Context): Boolean = try {
        dpm(ctx)?.isDeviceOwnerApp(ctx.packageName) == true
    } catch (e: Exception) {
        false
    }

    /** Aplica as travas. Seguro chamar várias vezes (só faz algo no modo protegido). */
    fun aplicar(ctx: Context) {
        if (!ativo(ctx)) return
        val dpm = dpm(ctx) ?: return
        val adm = admin(ctx)

        val restricoes = mutableListOf(
            UserManager.DISALLOW_CONFIG_LOCATION,          // não deixa ligar/desligar a localização
            UserManager.DISALLOW_CONFIG_MOBILE_NETWORKS,   // não deixa mexer na rede móvel
            UserManager.DISALLOW_CONFIG_DATE_TIME,         // não deixa adulterar o relógio
            UserManager.DISALLOW_SAFE_BOOT,                // modo de segurança desligaria o app
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) restricoes += UserManager.DISALLOW_AIRPLANE_MODE
        for (r in restricoes) {
            try { dpm.addUserRestriction(adm, r) } catch (e: Exception) { Log.w(TAG, "restrição $r", e) }
        }

        try { dpm.setUninstallBlocked(adm, ctx.packageName, true) } catch (e: Exception) { Log.w(TAG, "desinstalação", e) }
        religarLocalizacao(ctx)

        val permissoes = mutableListOf(
            Manifest.permission.ACCESS_FINE_LOCATION,
            Manifest.permission.ACCESS_COARSE_LOCATION,
            Manifest.permission.CAMERA,
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) permissoes += Manifest.permission.ACCESS_BACKGROUND_LOCATION
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) permissoes += Manifest.permission.POST_NOTIFICATIONS
        for (p in permissoes) {
            try {
                dpm.setPermissionGrantState(adm, ctx.packageName, p, DevicePolicyManager.PERMISSION_GRANT_STATE_GRANTED)
            } catch (e: Exception) {
                Log.w(TAG, "permissão $p", e)
            }
        }
    }

    /** Liga a localização à força (Android 11+ no modo protegido). Devolve true se conseguiu. */
    fun religarLocalizacao(ctx: Context): Boolean {
        if (!ativo(ctx) || Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return false
        return try {
            dpm(ctx)?.setLocationEnabled(admin(ctx), true)
            true
        } catch (e: Exception) {
            Log.w(TAG, "religar localização", e)
            false
        }
    }
}
