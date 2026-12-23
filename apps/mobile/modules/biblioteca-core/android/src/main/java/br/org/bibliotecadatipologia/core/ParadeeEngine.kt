package br.org.bibliotecadatipologia.core

import android.content.Context
import ai.onnxruntime.*
import java.nio.LongBuffer
import java.nio.FloatBuffer
import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder

class ParadeeEngine(context: Context) : AutoCloseable {

    companion object {
        init {
            System.loadLibrary("serafina_phonemas")
        }
    }

    private external fun tokenize(text: String): LongArray

    private val env = OrtEnvironment.getEnvironment()

    private val session = OrtSession.SessionOptions().use { options ->
        options.setIntraOpNumThreads(2)
        options.setInterOpNumThreads(1)

        val model = context.assets
            .open("paradee/dora.onnx")
            .use { it.readBytes() }

        env.createSession(model, options)
    }

    private fun chunks(text: String): List<String> {
        val parts = mutableListOf<String>()
        var current = ""

        for (word in text.split(Regex("\\s+"))) {
            if (word.isBlank()) continue

            for (piece in word.chunked(60)) {
                if (current.length + piece.length > 90) {
                    if (current.isNotBlank()) parts.add(current)
                    current = ""
                }

                current = "$current $piece".trim()

                if (piece.last() in ".!?;") {
                    parts.add(current)
                    current = ""
                }
            }
        }

        if (current.isNotBlank()) parts.add(current)
        return parts
    }

    fun synthesize(
        text: String,
        cancelled: () -> Boolean = { false }
    ): ByteArray {

        val clean = text
            .replace(Regex("\\[([^\\]]+)\\]\\([^)]+\\)"), "$1")
            .replace(Regex("https?://\\S+"), "")
            .replace(Regex("[*_#`~>|]"), "")
            .trim()

        val pcm = ByteArrayOutputStream()

        for (part in chunks(clean)) {
            if (cancelled()) throw InterruptedException()

            val ids = tokenize(part)
            if (ids.size <= 2) continue

            val tensors = mutableMapOf<String, OnnxTensor>()

            try {
                tensors["input_ids"] = OnnxTensor.createTensor(
                    env,
                    LongBuffer.wrap(ids),
                    longArrayOf(1, ids.size.toLong())
                )

                tensors["speed"] = OnnxTensor.createTensor(
                    env,
                    FloatBuffer.wrap(floatArrayOf(1.0f)),
                    longArrayOf(1)
                )

                if ("voice" in session.inputNames) {
                    tensors["voice"] = OnnxTensor.createTensor(
                        env,
                        LongBuffer.wrap(longArrayOf(0)),
                        longArrayOf(1)
                    )
                }

                session.run(tensors).use { result ->
                    val audio = result[0] as OnnxTensor
                    val samples = audio.floatBuffer

                    while (samples.hasRemaining()) {
                        val value = samples.get()
                            .coerceIn(-1f, 1f)

                        val sample = (value * 32767f).toInt()
                        pcm.write(sample and 255)
                        pcm.write((sample shr 8) and 255)
                    }
                }
            } finally {
                tensors.values.forEach { it.close() }
            }
        }

        val bytes = pcm.toByteArray()
        require(bytes.isNotEmpty())

        val header = ByteBuffer.allocate(44)
            .order(ByteOrder.LITTLE_ENDIAN)

        header.put("RIFF".toByteArray())
        header.putInt(36 + bytes.size)
        header.put("WAVE".toByteArray())
        header.put("fmt ".toByteArray())
        header.putInt(16)
        header.putShort(1.toShort())
        header.putShort(1.toShort())
        header.putInt(24000)
        header.putInt(48000)
        header.putShort(2.toShort())
        header.putShort(16.toShort())
        header.put("data".toByteArray())
        header.putInt(bytes.size)

        return header.array() + bytes
    }

    override fun close() {
        session.close()
    }
}
