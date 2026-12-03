package nl.richardvandermeer.kindy.widgets

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Shader
import android.graphics.Typeface
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import kotlin.math.max
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Round pictures of people for widgets and launcher shortcuts: their photo
 * when it is a web address (downloaded once and kept in the cache), otherwise
 * their initials on the same soft colours the app uses.
 */
internal object Avatars {
    private const val MAX_DOWNLOAD_BYTES = 3_000_000
    private const val PHOTO_SIZE = 192

    /** Same tones as the app's avatars, chosen by the same hash of the name. */
    private val tones = listOf(
        0xFFF7D9BF.toInt() to 0xFFE6C6FF.toInt(),
        0xFFD9EFFF.toInt() to 0xFFF2CBDD.toInt(),
        0xFFD8F1DC.toInt() to 0xFFFFF0BD.toInt(),
        0xFFFFE3D7.toInt() to 0xFFD6E7FF.toInt(),
    )
    private const val INK = 0xFF1C0752.toInt()

    suspend fun bitmap(context: Context, person: WidgetPerson, sizePx: Int): Bitmap =
        withContext(Dispatchers.IO) {
            val photo = person.photo?.let { photo(context, it) }
            if (photo != null) round(photo, sizePx) else initials(person.name, person.initials, sizePx)
        }

    /** A cached photo, downloading it the first time; null when it cannot be had. */
    private fun photo(context: Context, url: String): Bitmap? {
        val file = File(File(context.cacheDir, "widget-photos").apply { mkdirs() }, "${sha1(url)}.png")
        if (file.exists()) BitmapFactory.decodeFile(file.path)?.let { return it }
        return try {
            val connection = (URL(url).openConnection() as HttpURLConnection).apply {
                connectTimeout = 5_000
                readTimeout = 5_000
                instanceFollowRedirects = true
            }
            try {
                if (connection.responseCode != 200 || connection.url.protocol != "https") return null
                val bytes = connection.inputStream.use { input ->
                    val buffer = input.readNBytesCompat(MAX_DOWNLOAD_BYTES + 1)
                    if (buffer.size > MAX_DOWNLOAD_BYTES) return null
                    buffer
                }
                val decoded = decodeScaled(bytes, PHOTO_SIZE) ?: return null
                file.outputStream().use { decoded.compress(Bitmap.CompressFormat.PNG, 100, it) }
                decoded
            } finally {
                connection.disconnect()
            }
        } catch (error: Exception) {
            null
        }
    }

    private fun java.io.InputStream.readNBytesCompat(limit: Int): ByteArray {
        val output = java.io.ByteArrayOutputStream()
        val chunk = ByteArray(16_384)
        while (output.size() < limit) {
            val read = read(chunk, 0, minOf(chunk.size, limit - output.size()))
            if (read < 0) break
            output.write(chunk, 0, read)
        }
        return output.toByteArray()
    }

    private fun decodeScaled(bytes: ByteArray, target: Int): Bitmap? {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
        var sample = 1
        while (max(bounds.outWidth, bounds.outHeight) / (sample * 2) >= target) sample *= 2
        return BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = sample })
    }

    private fun round(source: Bitmap, size: Int): Bitmap {
        val output = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val scale = size.toFloat() / minOf(source.width, source.height)
        val matrix = Matrix().apply {
            setScale(scale, scale)
            postTranslate((size - source.width * scale) / 2f, (size - source.height * scale) / 2f)
        }
        val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG).apply {
            shader = BitmapShader(source, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP).apply {
                setLocalMatrix(matrix)
            }
        }
        Canvas(output).drawCircle(size / 2f, size / 2f, size / 2f, paint)
        return output
    }

    fun initials(name: String, initials: String, size: Int, roundShape: Boolean = true): Bitmap {
        var hash = 0L
        for (character in name) hash = (hash * 31 + character.code) and 0xFFFFFFFFL
        val (from, to) = tones[(hash % tones.size).toInt()]
        val output = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(output)
        val background = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            shader = LinearGradient(0f, 0f, size.toFloat(), size.toFloat(), from, to, Shader.TileMode.CLAMP)
        }
        if (roundShape) {
            canvas.drawCircle(size / 2f, size / 2f, size / 2f, background)
        } else {
            canvas.drawRect(0f, 0f, size.toFloat(), size.toFloat(), background)
        }
        val text = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = INK
            textAlign = Paint.Align.CENTER
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            textSize = size * 0.36f
        }
        val baseline = size / 2f - (text.descent() + text.ascent()) / 2f
        canvas.drawText(initials.ifBlank { name.take(1).uppercase() }, size / 2f, baseline, text)
        return output
    }

    /** A square, full-bleed version for adaptive launcher icons. */
    suspend fun iconBitmap(context: Context, person: WidgetPerson, sizePx: Int): Bitmap =
        withContext(Dispatchers.IO) {
            val photo = person.photo?.let { photo(context, it) }
            if (photo != null) {
                val output = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888)
                val scale = sizePx.toFloat() / minOf(photo.width, photo.height)
                val matrix = Matrix().apply {
                    setScale(scale, scale)
                    postTranslate((sizePx - photo.width * scale) / 2f, (sizePx - photo.height * scale) / 2f)
                }
                Canvas(output).drawBitmap(photo, matrix, Paint(Paint.FILTER_BITMAP_FLAG))
                output
            } else {
                initials(person.name, person.initials, sizePx, roundShape = false)
            }
        }

    private fun sha1(value: String): String =
        MessageDigest.getInstance("SHA-1").digest(value.toByteArray()).joinToString("") { "%02x".format(it) }
}
