package br.org.fspss.localizaacs

import android.Manifest
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.Matrix
import android.media.ExifInterface
import android.os.Bundle
import android.util.Size
import android.view.Gravity
import android.view.MotionEvent
import android.view.Surface
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.Button
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.Preview
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import java.io.File

/** Tela que abre quando o painel pede uma foto. */
class FotoActivity : AppCompatActivity() {

    companion object {
        const val EXTRA_COMANDO = "comando_id"
        private const val TEXTO_INICIAL = "A coordenação pediu uma foto.\nToque em Tirar foto."
    }

    private var comandoId: String? = null
    private var captura: ImageCapture? = null
    private var lente = CameraSelector.LENS_FACING_FRONT
    private var arquivo: File? = null
    private var enviando = false
    /** true depois que a foto foi enviada ou o pedido foi recusado — não informa duas vezes. */
    private var finalizado = false

    private lateinit var visor: PreviewView
    private lateinit var imagem: ImageView
    private lateinit var titulo: TextView
    private lateinit var btnTrocar: Button
    private lateinit var btnTirar: Button
    private lateinit var btnRefazer: Button
    private lateinit var btnEnviar: Button
    private lateinit var btnFechar: Button

    private val pedirCamera = registerForActivityResult(ActivityResultContracts.RequestPermission()) { ok ->
        if (ok) iniciarCamera() else titulo.text = "Sem permissão de câmera. Libere no app Localiza ACS."
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        acordarTela()
        comandoId = intent.getStringExtra(EXTRA_COMANDO)
        montarTela()
        if (Permissoes.camera(this)) iniciarCamera() else pedirCamera.launch(Manifest.permission.CAMERA)

        // Voltar = fechar a tela sem tirar a foto
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                recusarEFechar("Fechou a tela sem tirar a foto")
            }
        })
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val novo = intent.getStringExtra(EXTRA_COMANDO)
        if (novo != null && novo != comandoId) {
            // chegou um pedido novo com a tela aberta: recomeça para ele
            comandoId = novo
            finalizado = false
            if (!enviando) refazer()
        }
    }

    /** Apertou Início ou trocou de app: conta como recusa. */
    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        if (!enviando && !finalizado) recusarEFechar("Saiu da tela sem tirar a foto")
    }

    /** Qualquer toque na tela para o som de aviso. */
    override fun dispatchTouchEvent(ev: MotionEvent): Boolean {
        if (ev.action == MotionEvent.ACTION_DOWN) AvisoFoto.parar()
        return super.dispatchTouchEvent(ev)
    }

    override fun onDestroy() {
        AvisoFoto.parar()
        if (isFinishing && !enviando && !finalizado) recusar("Fechou a tela sem tirar a foto")
        super.onDestroy()
    }

    /** Informa ao painel que o pedido foi recusado (uma vez só). */
    private fun recusar(motivo: String) {
        if (finalizado) return
        finalizado = true
        comandoId?.let { Comandos.informar(this, it, "recusado", motivo) }
        Notificacoes.cancelar(this, Notificacoes.ID_FOTO)
        AvisoFoto.parar()
        arquivo?.delete()
    }

    private fun recusarEFechar(motivo: String) {
        if (enviando) return   // não interrompe um envio em andamento
        recusar(motivo)
        finish()
    }

    // -----------------------------------------------------------------

    private fun montarTela() {
        val raiz = FrameLayout(this).apply { setBackgroundColor(Color.BLACK) }

        visor = PreviewView(this).apply {
            scaleType = PreviewView.ScaleType.FILL_CENTER
            implementationMode = PreviewView.ImplementationMode.COMPATIBLE
        }
        imagem = ImageView(this).apply {
            scaleType = ImageView.ScaleType.FIT_CENTER
            setBackgroundColor(Color.BLACK)
            visibility = View.GONE
        }
        titulo = TextView(this).apply {
            text = TEXTO_INICIAL
            textSize = 20f
            setTextColor(Color.WHITE)
            typeface = android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.NORMAL)
            gravity = Gravity.CENTER
            background = fundo(Color.argb(175, 15, 23, 42), 999)
            setPadding(dp(22), dp(14), dp(22), dp(14))
        }
        val barra = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            background = android.graphics.drawable.GradientDrawable(
                android.graphics.drawable.GradientDrawable.Orientation.BOTTOM_TOP,
                intArrayOf(Color.argb(220, 15, 23, 42), Color.argb(0, 15, 23, 42)),
            )
            setPadding(dp(16), dp(40), dp(16), dp(24))
        }

        btnFechar = botao("Fechar", Estilo.VIDRO) { recusarEFechar("Fechou a tela sem tirar a foto") }
        btnTrocar = botao("Trocar câmera", Estilo.VIDRO) { trocarCamera() }
        btnTirar = botao("Tirar foto") { tirar() }.apply { textSize = 20f; minHeight = dp(60) }
        btnRefazer = botao("Tirar outra", Estilo.VIDRO) { refazer() }.apply { visibility = View.GONE }
        btnEnviar = botao("Enviar foto", Estilo.SUCESSO) { enviar() }.apply { textSize = 20f; minHeight = dp(60); visibility = View.GONE }
        fun peso(p: Float) = LinearLayout.LayoutParams(0, WRAP_CONTENT, p).apply { setMargins(dp(6), 0, dp(6), 0) }
        barra.addView(btnFechar, peso(1f))
        barra.addView(btnTrocar, peso(1.2f))
        barra.addView(btnRefazer, peso(1.2f))
        barra.addView(btnTirar, peso(1.6f))
        barra.addView(btnEnviar, peso(1.6f))

        raiz.addView(visor, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        raiz.addView(imagem, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        raiz.addView(titulo, FrameLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT, Gravity.TOP or Gravity.CENTER_HORIZONTAL).apply {
            setMargins(dp(16), dp(24), dp(16), 0)
        })
        raiz.addView(barra, FrameLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT, Gravity.BOTTOM))
        setContentView(raiz)
    }

    private fun iniciarCamera() {
        val futuro = ProcessCameraProvider.getInstance(this)
        futuro.addListener({
            val provider = try {
                futuro.get()
            } catch (e: Exception) {
                titulo.text = "Não foi possível abrir a câmera."
                return@addListener
            }

            var seletor = CameraSelector.Builder().requireLensFacing(lente).build()
            if (!temCamera(provider, seletor)) {
                lente = if (lente == CameraSelector.LENS_FACING_FRONT) CameraSelector.LENS_FACING_BACK
                else CameraSelector.LENS_FACING_FRONT
                seletor = CameraSelector.Builder().requireLensFacing(lente).build()
            }

            val preview = Preview.Builder().build().also { it.setSurfaceProvider(visor.surfaceProvider) }
            val cap = ImageCapture.Builder()
                .setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY)
                .setJpegQuality(80)
                .setResolutionSelector(
                    ResolutionSelector.Builder()
                        .setResolutionStrategy(
                            ResolutionStrategy(
                                Size(1600, 1200),
                                ResolutionStrategy.FALLBACK_RULE_CLOSEST_LOWER_THEN_HIGHER,
                            )
                        )
                        .build()
                )
                .setTargetRotation(visor.display?.rotation ?: Surface.ROTATION_0)
                .build()

            try {
                provider.unbindAll()
                provider.bindToLifecycle(this, seletor, preview, cap)
                captura = cap
            } catch (e: Exception) {
                titulo.text = "Erro na câmera: ${e.message}"
            }
        }, ContextCompat.getMainExecutor(this))
    }

    private fun temCamera(p: ProcessCameraProvider, s: CameraSelector) =
        try { p.hasCamera(s) } catch (e: Exception) { false }

    private fun trocarCamera() {
        lente = if (lente == CameraSelector.LENS_FACING_FRONT) CameraSelector.LENS_FACING_BACK
        else CameraSelector.LENS_FACING_FRONT
        iniciarCamera()
    }

    private fun tirar() {
        val cap = captura ?: return
        btnTirar.isEnabled = false
        val f = File(cacheDir, "foto_${System.currentTimeMillis()}.jpg")
        cap.takePicture(
            ImageCapture.OutputFileOptions.Builder(f).build(),
            ContextCompat.getMainExecutor(this),
            object : ImageCapture.OnImageSavedCallback {
                override fun onImageSaved(r: ImageCapture.OutputFileResults) {
                    arquivo?.delete()
                    arquivo = f
                    mostrarResultado(f)
                }

                override fun onError(e: ImageCaptureException) {
                    btnTirar.isEnabled = true
                    titulo.text = "Não foi possível tirar a foto. Tente de novo."
                }
            },
        )
    }

    private fun mostrarResultado(f: File) {
        imagem.setImageBitmap(miniatura(f))
        imagem.visibility = View.VISIBLE
        titulo.text = "Ficou boa? Toque em Enviar foto."
        btnTirar.visibility = View.GONE
        btnTrocar.visibility = View.GONE
        btnRefazer.visibility = View.VISIBLE
        btnEnviar.visibility = View.VISIBLE
        btnTirar.isEnabled = true
    }

    private fun refazer() {
        arquivo?.delete()
        arquivo = null
        imagem.setImageDrawable(null)
        imagem.visibility = View.GONE
        titulo.text = TEXTO_INICIAL
        btnTirar.visibility = View.VISIBLE
        btnTrocar.visibility = View.VISIBLE
        btnRefazer.visibility = View.GONE
        btnEnviar.visibility = View.GONE
    }

    private fun enviar() {
        val f = arquivo ?: return
        if (enviando) return
        val prefs = Prefs(this)
        val token = prefs.token ?: run {
            titulo.text = "Este tablet não está cadastrado."
            return
        }
        enviando = true
        btnEnviar.isEnabled = false
        btnRefazer.isEnabled = false
        btnFechar.isEnabled = false
        titulo.text = "Enviando…"

        val campos = mutableMapOf("tirada_em" to f.lastModified().toString())
        comandoId?.let { campos["comando_id"] = it }
        prefs.ultimaPosicao()?.takeIf { System.currentTimeMillis() - it.quando < 5 * 60_000L }?.let {
            campos["lat"] = it.lat.toString()
            campos["lng"] = it.lng.toString()
            if (it.precisao >= 0) campos["precisao"] = it.precisao.toString()
        }

        Thread {
            val erro = try {
                Api.postFoto(token, f, campos)
                null
            } catch (e: Exception) {
                e.message ?: "sem conexão"
            }
            runOnUiThread {
                enviando = false
                if (erro == null) {
                    finalizado = true
                    Notificacoes.cancelar(this, Notificacoes.ID_FOTO)
                    f.delete()
                    Toast.makeText(this, "Foto enviada. Obrigado!", Toast.LENGTH_LONG).show()
                    finish()
                } else {
                    titulo.text = "Não foi possível enviar: $erro\nVerifique a internet e toque em Enviar foto de novo."
                    btnEnviar.isEnabled = true
                    btnRefazer.isEnabled = true
                    btnFechar.isEnabled = true
                }
            }
        }.start()
    }

    /** Lê a foto reduzida e já girada conforme o EXIF, só para mostrar na tela. */
    private fun miniatura(f: File): Bitmap? {
        val limites = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(f.path, limites)
        var amostra = 1
        while (limites.outWidth / amostra > 1200 || limites.outHeight / amostra > 1200) amostra *= 2
        val bmp = BitmapFactory.decodeFile(f.path, BitmapFactory.Options().apply { inSampleSize = amostra })
            ?: return null
        val graus = when (
            ExifInterface(f.path).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)
        ) {
            ExifInterface.ORIENTATION_ROTATE_90 -> 90f
            ExifInterface.ORIENTATION_ROTATE_180 -> 180f
            ExifInterface.ORIENTATION_ROTATE_270 -> 270f
            else -> 0f
        }
        if (graus == 0f) return bmp
        val m = Matrix().apply { postRotate(graus) }
        return Bitmap.createBitmap(bmp, 0, 0, bmp.width, bmp.height, m, true)
    }
}
