package br.org.bibliotecadatipologia.core

import android.content.Context
import android.content.ContentValues
import android.database.sqlite.SQLiteOpenHelper
import android.database.sqlite.SQLiteDatabase
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

private object NativeRust {
  val available = try {
    System.loadLibrary("biblioteca_core")
    true
  } catch (_: LinkageError) { false }
  external fun search(raw: String, query: String, topic: String, school: String): String?
}

private class Catalogue(context: Context) : SQLiteOpenHelper(context, "biblioteca-catalogue.db", null, 1) {
  override fun onCreate(db: SQLiteDatabase) {
    db.execSQL("CREATE TABLE entries (kind TEXT NOT NULL, id TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(kind,id))")
  }
  override fun onUpgrade(db: SQLiteDatabase, old: Int, new: Int) {}
  @Synchronized fun read(): String {
    val snapshot = JSONObject()
    for (kind in listOf("books", "publications")) {
      val rows = JSONArray()
      readableDatabase.rawQuery("SELECT payload FROM entries WHERE kind=? ORDER BY rowid", arrayOf(kind)).use { cursor ->
        while (cursor.moveToNext()) rows.put(JSONObject(cursor.getString(0)))
      }
      snapshot.put(kind, rows)
    }
    return snapshot.toString()
  }
  @Synchronized fun write(raw: String) {
    val snapshot = JSONObject(raw)
    val db = writableDatabase
    db.beginTransaction()
    try {
      db.delete("entries", null, null)
      for (kind in listOf("books", "publications")) {
        val rows = snapshot.getJSONArray(kind)
        for (i in 0 until rows.length()) {
          val row = rows.getJSONObject(i)
          if (row.optString("status") != "published") continue
          // Never persist authenticated/private content or publication HTML.
          if (kind == "publications") row.remove("html")
          db.insertOrThrow("entries", null, ContentValues().apply {
            put("kind", kind); put("id", row.getString("id")); put("payload", row.toString())
          })
        }
      }
      db.setTransactionSuccessful()
    } finally { db.endTransaction() }
  }
}

class BibliotecaCoreModule : Module() {
  private val context: Context get() = requireNotNull(appContext.reactContext).applicationContext
  private val catalogueDelegate = lazy { Catalogue(context) }
  private val catalogue by catalogueDelegate
  private fun hash(key: String): String = MessageDigest.getInstance("SHA-256").digest(key.toByteArray(Charsets.UTF_8))
      .joinToString("") { "%02x".format(it) }
  private fun pdf(key: String): File {
    val hash = hash(key)
    return File(File(context.noBackupFilesDir, "offline-pdfs").apply { mkdirs() }, "$hash.pdf")
  }
  override fun definition() = ModuleDefinition {
    Name("BibliotecaCore")
    AsyncFunction("coverCacheKey") { id: String -> hash(id) }
    AsyncFunction("extendCover") { uri: String -> CoverExtension.render(context, uri) }
    AsyncFunction("search") { raw: String, query: String, topic: String, school: String ->
      if (NativeRust.available) NativeRust.search(raw, query, topic, school) else null
    }
    AsyncFunction("readCatalogue") { catalogue.read() }
    AsyncFunction("writeCatalogue") { raw: String -> catalogue.write(raw) }
    AsyncFunction("localPdf") { key: String -> pdf(key).takeIf { it.isFile }?.let { android.net.Uri.fromFile(it).toString() } }
    AsyncFunction("removePdf") { key: String -> pdf(key).let { !it.exists() || it.delete() } }
    AsyncFunction("downloadPdf") { key: String, source: String ->
      val target = pdf(key)
      val temp = File.createTempFile("download-", ".tmp", target.parentFile!!)
      try {
        val url = URL(source)
        require(url.protocol == "https")
        val connection = url.openConnection() as HttpURLConnection
        connection.connectTimeout = 15000
        connection.readTimeout = 30000
        connection.instanceFollowRedirects = false
        try {
          require(connection.responseCode == 200) { "Download indisponível" }
          val limit = 100L * 1024 * 1024
          require(connection.contentLengthLong <= limit) { "PDF muito grande" }
          connection.inputStream.use { input ->
            temp.outputStream().use { output ->
              val buffer = ByteArray(65536)
              var total = 0L
              while (true) {
                val n = input.read(buffer)
                if (n < 0) break
                total += n
                require(total <= limit) { "PDF muito grande" }
                output.write(buffer, 0, n)
              }
            }
          }
          val header = temp.inputStream().use { input ->
            val buffer = ByteArray(1024)
            val count = input.read(buffer).coerceAtLeast(0)
            String(buffer, 0, count, Charsets.ISO_8859_1)
          }
          require(header.contains("%PDF-")) { "Arquivo inválido" }
          require(temp.renameTo(target)) { "Não foi possível salvar o PDF" }
          android.net.Uri.fromFile(target).toString()
        } finally { connection.disconnect() }
      } finally { temp.delete() }
    }
    OnDestroy { if (catalogueDelegate.isInitialized()) catalogue.close() }
  }
}
