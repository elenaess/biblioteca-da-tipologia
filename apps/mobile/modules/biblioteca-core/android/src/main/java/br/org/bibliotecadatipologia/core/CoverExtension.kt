package br.org.bibliotecadatipologia.core

import android.content.Context
import android.graphics.*
import android.net.Uri
import java.io.File
import java.security.MessageDigest
import kotlin.math.*

internal object CoverExtension {
  // Only remove narrow neutral scan bars with an unambiguous boundary.
  private fun inset(b: Bitmap, horizontal: Boolean, far: Boolean): Int {
    val span = if (horizontal) b.width else b.height
    val depth = if (horizontal) b.height else b.width
    val limit = (depth * .035).toInt()
    if (limit == 0) return 0
    fun row(d: Int): List<Int> {
      val v = if (far) depth - 1 - d else d
      return (0..31).map {
        val u = (span * (.05 + .90 * it / 31)).toInt()
        if (horizontal) b.getPixel(u,v) else b.getPixel(v,u)
      }.filter { Color.alpha(it) >= 245 }
    }
    val edge = row(0)
    if (edge.size < 30) return 0
    val channels = listOf(16,8,0)
    val rgb = channels.map { shift -> edge.map { (it shr shift) and 255 }.sorted()[edge.size/2] }
    if (rgb.maxOrNull()!! > 185 || rgb.maxOrNull()!! - rgb.minOrNull()!! > 22) return 0
    fun diff(pixel: Int) = channels.indices.maxOf { abs(((pixel shr channels[it]) and 255) - rgb[it]) }
    if (edge.count { diff(it) <= 13 } < .97 * edge.size) return 0
    for (d in 1..limit) {
      val samples = row(d)
      if (samples.size < 30) return 0
      if (samples.count { diff(it) <= 18 } >= .94 * samples.size) continue
      return if ((d..d+2).all { n ->
        val line = row(n)
        line.size >= 30 && line.count { diff(it) >= 40 } >= .94 * line.size
      }) d else 0
    }
    return 0
  }

  @Synchronized fun render(context: Context, uri: String): String? {
    val file = File(Uri.parse(uri).path ?: return null).canonicalFile
    val cache = context.cacheDir.canonicalFile
    if (file.parentFile != cache || !file.name.startsWith("bdt-cover-") || !file.isFile) return null
    val key = file.name + ":" + file.lastModified() + ":" + file.length()
    val hash = MessageDigest.getInstance("SHA-256").digest(key.toByteArray()).joinToString("") { "%02x".format(it) }
    val target = File(cache, "extended-v1-$hash.jpg")
    if (target.isFile) return Uri.fromFile(target).toString()
    val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFile(file.path, opts)
    if (min(opts.outWidth, opts.outHeight) < 2) return null
    while (max(opts.outWidth, opts.outHeight) / opts.inSampleSize > 1800) opts.inSampleSize *= 2
    opts.inJustDecodeBounds = false
    val src = BitmapFactory.decodeFile(file.path,opts) ?: return null
    val out = Bitmap.createBitmap(600,900,Bitmap.Config.ARGB_8888)
    val temp = File(cache,target.name+".part")
    try {
      val l = inset(src,false,false)
      val r = src.width - inset(src,false,true)
      val t = inset(src,true,false)
      val b = src.height - inset(src,true,true)
      val w = r-l
      val h = b-t
      val scale = min(600.0/w,900.0/h)
      val x = ((600-w*scale)/2).roundToInt().coerceIn(0,299)
      val y = ((900-h*scale)/2).roundToInt().coerceIn(0,449)
      val canvas = Canvas(out)
      canvas.drawColor(Color.rgb(245,239,228))
      val paint = Paint(Paint.FILTER_BITMAP_FLAG)
      if (y > 0) {
        val d = min(12,(h*.012).toInt())
        val n = (h/100).coerceIn(1,4)
        canvas.drawBitmap(src,Rect(l,t+d,r,t+d+n),Rect(0,0,600,y+1),paint)
        canvas.drawBitmap(src,Rect(l,b-d-n,r,b-d),Rect(0,899-y,600,900),paint)
      } else if (x > 0) {
        val d = min(12,(w*.012).toInt())
        val n = (w/100).coerceIn(1,4)
        canvas.drawBitmap(src,Rect(l+d,t,l+d+n,b),Rect(0,0,x+1,900),paint)
        canvas.drawBitmap(src,Rect(r-d-n,t,r-d,b),Rect(599-x,0,600,900),paint)
      }
      canvas.drawBitmap(src,Rect(l,t,r,b),Rect(x,y,600-x,900-y),paint)
      if (!temp.outputStream().use { out.compress(Bitmap.CompressFormat.JPEG,94,it) } || !temp.renameTo(target)) return null
      return Uri.fromFile(target).toString()
    } finally {
      temp.delete()
      src.recycle()
      out.recycle()
    }
  }
}
