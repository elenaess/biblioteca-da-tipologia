package br.org.bibliotecadatipologia.core

import android.content.Intent
import android.media.MediaPlayer
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.*
import android.util.Base64
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

class SerafinaModule : Module() {
  private val ui = Handler(Looper.getMainLooper())
  private var recognizer: SpeechRecognizer? = null
  private var player: MediaPlayer? = null
  private var audioFile: File? = null
  private var listening = false
    private val neuralWorker = java.util.concurrent.Executors.newSingleThreadExecutor()
    private val speechGeneration = java.util.concurrent.atomic.AtomicLong(0)
    private var paradee: ParadeeEngine? = null
  private fun releaseAudio(){
    player?.release()
    player = null
    audioFile?.delete()
    audioFile = null
  }
  private fun finish(){
    listening = false
    ui.removeCallbacksAndMessages(null)
    val r = recognizer
    recognizer = null
    r?.destroy()
  }
  private fun emit(kind:String,text:String=""){
    sendEvent("speech", mapOf("kind" to kind,"text" to text))
  }
  private fun startSession(){
    if(!listening)return
    val ctx=appContext.reactContext ?: return
    try {
      if(!SpeechRecognizer.isRecognitionAvailable(ctx))throw IllegalStateException()
      val r=SpeechRecognizer.createSpeechRecognizer(ctx)
      recognizer=r
      r.setRecognitionListener(object:RecognitionListener{
        override fun onReadyForSpeech(params:Bundle?){}
        override fun onBeginningOfSpeech(){}
        override fun onRmsChanged(rmsdB:Float){}
        override fun onBufferReceived(buffer:ByteArray?){}
        override fun onEndOfSpeech(){}
        override fun onEvent(eventType:Int,params:Bundle?){}
        fun result(b:Bundle?)=b?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
        override fun onPartialResults(partialResults:Bundle?){
          if(recognizer===r)emit("partial",result(partialResults))
        }
        fun restart(){
          recognizer=null
          r.destroy()
          ui.postDelayed({startSession()},450)
        }
        override fun onResults(results:Bundle?){
          if(recognizer!==r)return
          emit("final",result(results))
          restart()
        }
        override fun onError(error:Int){
          if(recognizer!==r)return
          if(error==SpeechRecognizer.ERROR_NO_MATCH || error==SpeechRecognizer.ERROR_SPEECH_TIMEOUT)restart()
          else {finish();emit("error")}
        }
      })
      r.startListening(Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
        putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL,RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
        putExtra(RecognizerIntent.EXTRA_LANGUAGE,"pt-BR")
        putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS,true)
      })
    }catch(e:Exception){finish();emit("error")}
  }
  override fun definition()=ModuleDefinition{
    Name("SerafinaVoice")
    Events("speech")
    Function("listen"){speechGeneration.incrementAndGet();
      ui.post { releaseAudio();finish();listening=true;startSession() }
      Unit
    }
    Function("stop"){speechGeneration.incrementAndGet();
      ui.post {finish();releaseAudio()}
      Unit
    }

 Function("speakLocal"){ text:String ->
    val generation = speechGeneration.incrementAndGet()
    val ctx = appContext.reactContext ?: throw IllegalStateException()

    ui.post { releaseAudio() }

    neuralWorker.execute {
        try {
            if (speechGeneration.get() == generation) {
                val engine = paradee ?: ParadeeEngine(ctx).also {
                    paradee = it
                }

                val bytes = engine.synthesize(text) {
                    speechGeneration.get() != generation
                }

                if (speechGeneration.get() == generation) {
                    ui.post {
                        if (speechGeneration.get() == generation && !listening) {
                            try {
                                releaseAudio()
                                val file = File.createTempFile("dora-", ".wav", ctx.cacheDir)
                                audioFile = file
                                file.writeBytes(bytes)

                                val p = MediaPlayer()
                                player = p
                                p.setDataSource(file.absolutePath)
                                p.setOnPreparedListener {
                                    if (player === it) it.start()
                                }
                                p.setOnCompletionListener {
                                    if (player === it) releaseAudio()
                                }
                                p.setOnErrorListener { mp, _, _ ->
                                    if (player === mp) {
                                        releaseAudio()
                                        emit("audioError")
                                    }
                                    true
                                }
                                p.prepareAsync()
                            } catch (e: Exception) {
                                releaseAudio()
                                emit("audioError")
                            }
                        }
                    }
                }
            }
        } catch (e: Throwable) {
            if (speechGeneration.get() == generation) {
                android.util.Log.e("Serafina", "Paradee synthesis failed", e)
                ui.post { emit("audioError") }
            }
        }
    }
    Unit
 }

 AsyncFunction("play"){ data:String ->
      require(data.isNotEmpty() && data.length<8000001)
      val generation = speechGeneration.incrementAndGet()
      val bytes=Base64.decode(data,Base64.DEFAULT)
      require(bytes.size >= 4)
      val wav = data.startsWith("UklG")
      val mp3 = (bytes[0].toInt() == 73 && bytes[1].toInt() == 68 && bytes[2].toInt() == 51) || ((bytes[0].toInt() and 255) == 255 && (bytes[1].toInt() and 224) == 224)
      require(wav || mp3)
      val ctx=appContext.reactContext ?: throw IllegalStateException()
      ui.post {
        if(!listening && speechGeneration.get() == generation)try{
          releaseAudio()
          val file=File.createTempFile("sf-", if(wav) ".wav" else ".mp3",ctx.cacheDir)
          audioFile=file
          file.writeBytes(bytes)
          val p=MediaPlayer()
          player=p
          p.setDataSource(file.absolutePath)
          p.setOnPreparedListener { if(player===it)it.start() }
          p.setOnCompletionListener { if(player===it)releaseAudio() }
          p.setOnErrorListener { mp,_,_->if(player===mp){releaseAudio();emit("audioError")};true }
          p.prepareAsync()
        }catch(e:Exception){releaseAudio();emit("audioError")}
      }
      Unit
    }
    OnActivityEntersBackground { speechGeneration.incrementAndGet(); ui.post {finish();releaseAudio()} }
    OnDestroy {
        speechGeneration.incrementAndGet()
        neuralWorker.execute { paradee?.close(); paradee = null }
        neuralWorker.shutdown()
         ui.post {finish();releaseAudio()} }
  }
}
