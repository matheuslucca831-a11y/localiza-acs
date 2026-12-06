package br.org.fspss.localizaacs

import android.annotation.SuppressLint
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.os.BatteryManager
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.os.PowerManager
import android.os.SystemClock
import android.util.Log
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import com.google.android.gms.location.FusedLocationProviderClient
import com.google.android.gms.location.Granularity
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Serviço em primeiro plano que:
 *  - no expediente: liga o GPS em alta precisão (a cada N s), guarda os pontos
 *    na fila local e envia ao servidor;
 *  - fora do expediente: desliga o GPS e só consulta comandos (alarme) e mudanças de horário a cada 1 min;
 *  - executa os comandos que o servidor devolve.
 */
class RastreioService : Service() {

    companion object {
        private const val TAG = "RastreioService"
        const val ACAO_ENVIAR_AGORA = "br.org.fspss.localizaacs.ENVIAR_AGORA"
        private const val CICLO_FORA_MS = 60_000L
        private const val SYNC_FORA_MS = 60_000L   // fora do expediente: só busca comandos e mudanças de horário

        /** Inicia o serviço, se o tablet estiver cadastrado e com permissão de localização. */
        fun iniciar(ctx: Context, enviarAgora: Boolean = false) {
            if (!Prefs(ctx).cadastrado || !Permissoes.localizacaoOk(ctx)) return
            val i = Intent(ctx, RastreioService::class.java)
            if (enviarAgora) i.action = ACAO_ENVIAR_AGORA
            try {
                ContextCompat.startForegroundService(ctx, i)
            } catch (e: Exception) {
                Log.w(TAG, "Não foi possível iniciar o serviço", e)
            }
        }
    }

    private lateinit var prefs: Prefs
    private lateinit var fila: FilaPontos
    private lateinit var fused: FusedLocationProviderClient
    private lateinit var thread: HandlerThread
    private lateinit var handler: Handler

    private val rede = Executors.newSingleThreadExecutor()
    private val sincronizando = AtomicBoolean(false)
    private var wakeLock: PowerManager.WakeLock? = null

    @Volatile private var gpsIntervalo = 0   // 0 = GPS desligado
    @Volatile private var ultimaSync = 0L
    private var chaveNotificacao: String? = null

    private val callback = object : LocationCallback() {
        override fun onLocationResult(r: LocationResult) {
            val dentro = prefs.horario().dentro()
            for (l in r.locations) {
                if (dentro) fila.adicionar(l)
                prefs.salvarUltimaPosicao(l)
            }
        }
    }

    private val ciclo = object : Runnable {
        override fun run() {
            val proximo = try {
                executarCiclo()
            } catch (e: Exception) {
                Log.e(TAG, "Erro no ciclo", e)
                30_000L
            }
            handler.postDelayed(this, proximo)
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        prefs = Prefs(this)
        fila = FilaPontos.get(this)
        fused = LocationServices.getFusedLocationProviderClient(this)
        Notificacoes.criarCanais(this)
        thread = HandlerThread("rastreio").also { it.start() }
        handler = Handler(thread.looper)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val h = prefs.horario()
        try {
            ServiceCompat.startForeground(
                this,
                Notificacoes.ID_RASTREIO,
                Notificacoes.rastreio(this, h.dentro(), h),
                ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION,
            )
        } catch (e: Exception) {
            Log.e(TAG, "startForeground falhou", e)
            stopSelf()
            return START_NOT_STICKY
        }
        if (!prefs.cadastrado || !Permissoes.localizacaoOk(this)) {
            stopSelf()
            return START_NOT_STICKY
        }
        if (intent?.action == ACAO_ENVIAR_AGORA) ultimaSync = 0L
        handler.removeCallbacks(ciclo)
        handler.post(ciclo)
        return START_STICKY
    }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        desligarGps()
        soltarCpu()
        thread.quitSafely()
        rede.shutdown()
        super.onDestroy()
    }

    // -----------------------------------------------------------------

    /** Roda na thread "rastreio". Devolve quanto tempo esperar até o próximo ciclo. */
    private fun executarCiclo(): Long {
        val h = prefs.horario()
        val dentro = h.dentro()

        val chave = "$dentro-${h.intervaloSeg}"
        if (chave != chaveNotificacao) {
            chaveNotificacao = chave
            getSystemService(NotificationManager::class.java)
                ?.notify(Notificacoes.ID_RASTREIO, Notificacoes.rastreio(this, dentro, h))
        }

        if (dentro) {
            ligarGps(h)
            segurarCpu(h)
        } else {
            desligarGps()
            soltarCpu()
        }

        Atualizador.talvezVerificar(this)

        val periodo = if (dentro) h.intervaloSeg * 1000L else SYNC_FORA_MS
        if (ultimaSync == 0L || SystemClock.elapsedRealtime() - ultimaSync >= periodo - 1500) sincronizar()

        return if (dentro) h.intervaloSeg * 1000L else CICLO_FORA_MS
    }

    @SuppressLint("MissingPermission")
    private fun ligarGps(h: Horario) {
        if (gpsIntervalo == h.intervaloSeg) return
        if (!Permissoes.localizacaoOk(this)) {
            stopSelf()
            return
        }
        val ms = h.intervaloSeg * 1000L
        val req = LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, ms)
            .setMinUpdateIntervalMillis(ms)
            .setGranularity(Granularity.GRANULARITY_FINE)
            .setWaitForAccurateLocation(true)
            .build()
        fused.removeLocationUpdates(callback)
        fused.requestLocationUpdates(req, callback, thread.looper)
            .addOnFailureListener {
                Log.w(TAG, "Não foi possível ligar o GPS", it)
                gpsIntervalo = 0
            }
        gpsIntervalo = h.intervaloSeg
    }

    private fun desligarGps() {
        if (gpsIntervalo != 0) {
            fused.removeLocationUpdates(callback)
            gpsIntervalo = 0
        }
    }

    /** Mantém a CPU acordada no expediente para os envios não atrasarem (renovado a cada ciclo). */
    private fun segurarCpu(h: Horario) {
        val wl = wakeLock ?: getSystemService(PowerManager::class.java)
            ?.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "LocalizaACS:rastreio")
            ?.also {
                it.setReferenceCounted(false)
                wakeLock = it
            }
        wl?.acquire(h.intervaloSeg * 1000L + 60_000L)
    }

    private fun soltarCpu() {
        wakeLock?.let { if (it.isHeld) it.release() }
    }

    // -----------------------------------------------------------------

    private fun sincronizar() {
        if (!sincronizando.compareAndSet(false, true)) return
        ultimaSync = SystemClock.elapsedRealtime()
        rede.execute {
            try {
                enviarTudo()
            } catch (e: Api.ErroApi) {
                prefs.ultimoErro = e.message
                if (e.codigo == 401) handler.post { descadastrado() }
            } catch (e: Exception) {
                prefs.ultimoErro = "Sem conexão (${e.javaClass.simpleName})"
            } finally {
                sincronizando.set(false)
            }
        }
    }

    /** Envia a fila em lotes de 300 pontos (vários lotes se o tablet ficou sem sinal). */
    private fun enviarTudo() {
        val token = prefs.token ?: return
        fila.descartarAntigos()
        var voltas = 0
        do {
            val lote = fila.lote(300)
            val (bateria, carregando) = lerBateria()
            val corpo = JSONObject()
                .put("acao", "sincronizar")
                .put("pontos", lote.pontos)
                .put("bateria", if (bateria >= 0) bateria else JSONObject.NULL)
                .put("carregando", carregando)
                .put("gps_ativo", Permissoes.gpsLigado(this))
                .put("fila", fila.total())
                .put("versao", BuildConfig.VERSION_NAME)

            val resposta = Api.postJson(corpo, token)
            fila.removerAte(lote.ultimoId)

            resposta.optJSONObject("config")?.let { prefs.configJson = it.toString() }
            Comandos.executar(this, resposta.optJSONArray("comandos"))

            prefs.ultimoEnvioOk = System.currentTimeMillis()
            prefs.ultimoErro = null
            voltas++
        } while (lote.cheio && voltas < 10)
    }

    private fun lerBateria(): Pair<Int, Boolean> {
        val i = registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        val nivel = i?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
        val escala = i?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100
        val status = i?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
        val carregando = status == BatteryManager.BATTERY_STATUS_CHARGING ||
            status == BatteryManager.BATTERY_STATUS_FULL
        val pct = if (nivel >= 0 && escala > 0) nivel * 100 / escala else -1
        return pct to carregando
    }

    private fun descadastrado() {
        prefs.descadastrar()
        Notificacoes.aviso(this, "Tablet descadastrado", "Peça um novo código ao controlador e cadastre de novo.")
        stopSelf()
    }
}
