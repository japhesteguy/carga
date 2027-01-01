package io.github.japhesteguy.carga

import android.content.ContentUris
import android.content.Context
import android.net.Uri
import android.os.Environment
import android.provider.MediaStore.Downloads
import android.provider.MediaStore.MediaColumns.DISPLAY_NAME
import android.provider.MediaStore.MediaColumns.IS_PENDING
import android.provider.MediaStore.MediaColumns.MIME_TYPE
import android.provider.MediaStore.MediaColumns.RELATIVE_PATH
import android.provider.MediaStore.MediaColumns._ID
import android.util.Log
import androidx.core.content.contentValuesOf

private val NAME = Regex("""carga-backup-\d{4}-\d\d-\d\d\.json""")

/** The dated names sort by day, so the oldest are the last ones. */
fun filesToDelete(names: List<String>, keep: Int = 30) = names.filter(NAME::matches).sortedDescending().drop(keep)

/**
 * One copy per day in Download/Carga. An app needs no permission there for its own files, and they stay when it is uninstalled.
 * A reinstalled app no longer sees the older ones: they are left alone.
 */
class BackupFolder(context: Context) {
    private val files = context.contentResolver
    private val folder = "${Environment.DIRECTORY_DOWNLOADS}/Carga/"

    fun save(name: String, text: String): Boolean {
        var unfinished: Uri? = null
        return try {
            require(NAME.matches(name)) { "Not a backup name: $name" }
            // Hidden under another name until it is complete, so a failure never touches today's earlier copy
            val new = files.insert(Downloads.EXTERNAL_CONTENT_URI, contentValuesOf(
                DISPLAY_NAME to "new-$name", MIME_TYPE to "application/json", RELATIVE_PATH to folder, IS_PENDING to 1))!!
            unfinished = new
            files.openOutputStream(new, "wt")!!.use { it.write(text.toByteArray()) }
            val old = saved()
            old[name]?.let { files.delete(it, null, null) }
            files.update(new, contentValuesOf(DISPLAY_NAME to name, IS_PENDING to 0), null, null)
            unfinished = null
            for (extra in filesToDelete((old.keys + name).toList())) old[extra]?.let { files.delete(it, null, null) }
            true
        } catch (e: Exception) {
            Log.e("Carga", "The automatic copy failed", e)
            unfinished?.let { runCatching { files.delete(it, null, null) } }
            false
        }
    }

    private fun saved(): Map<String, Uri> = buildMap {
        files.query(Downloads.EXTERNAL_CONTENT_URI, arrayOf(_ID, DISPLAY_NAME), "$RELATIVE_PATH = ?", arrayOf(folder), null)?.use {
            while (it.moveToNext()) put(it.getString(1), ContentUris.withAppendedId(Downloads.EXTERNAL_CONTENT_URI, it.getLong(0)))
        }
    }
}
