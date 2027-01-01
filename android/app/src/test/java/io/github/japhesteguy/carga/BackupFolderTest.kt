package io.github.japhesteguy.carga

import android.content.ContentProvider
import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.database.MatrixCursor
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.provider.MediaStore.MediaColumns.DISPLAY_NAME
import android.provider.MediaStore.MediaColumns.IS_PENDING
import android.provider.MediaStore.MediaColumns.RELATIVE_PATH
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.io.File
import java.io.FileNotFoundException

/** Stands in for the phone's Downloads. The same checks run on real Android in androidTest. */
class FakeDownloads : ContentProvider() {
    class Row(val values: ContentValues, val file: File)
    val rows = sortedMapOf<Long, Row>()
    var full = false

    fun visible() = rows.values.filter { it.values.getAsInteger(IS_PENDING) == 0 }
        .associate { it.values.getAsString(RELATIVE_PATH) + it.values.getAsString(DISPLAY_NAME) to it.file.readText() }

    override fun onCreate() = true
    override fun getType(uri: Uri) = "application/json"
    override fun insert(uri: Uri, values: ContentValues?): Uri {
        val id = (rows.keys.lastOrNull() ?: 0) + 1
        rows[id] = Row(ContentValues(values), File.createTempFile("download", null))
        return ContentUris.withAppendedId(uri, id)
    }
    override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor {
        if (full) throw FileNotFoundException("No space left")
        return ParcelFileDescriptor.open(rows.getValue(ContentUris.parseId(uri)).file, ParcelFileDescriptor.parseMode(mode))
    }
    override fun update(uri: Uri, values: ContentValues?, where: String?, args: Array<String>?): Int {
        rows.getValue(ContentUris.parseId(uri)).values.putAll(values)
        return 1
    }
    override fun delete(uri: Uri, where: String?, args: Array<String>?) = if (rows.remove(ContentUris.parseId(uri)) == null) 0 else 1
    override fun query(uri: Uri, columns: Array<String>?, where: String?, args: Array<String>?, order: String?) = MatrixCursor(columns).apply {
        for ((id, row) in rows) if (row.values.getAsInteger(IS_PENDING) == 0 && row.values.getAsString(RELATIVE_PATH) == args!![0]) {
            addRow(columns!!.map { if (it == DISPLAY_NAME) row.values.getAsString(it) else id })
        }
    }
}

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class BackupFolderTest {
    private val context: Context = RuntimeEnvironment.getApplication()
    private lateinit var downloads: FakeDownloads
    private val day1 = "carga-backup-2027-01-01.json"

    @Before fun setUp() { downloads = Robolectric.setupContentProvider(FakeDownloads::class.java, "media") }

    @Test fun `keeps the newest 30`() {
        val names = (1..31).map { "carga-backup-2027-01-%02d.json".format(it) } + "carga-backup-2026-12-31.json"
        assertEquals(listOf("carga-backup-2027-01-01.json", "carga-backup-2026-12-31.json"), filesToDelete(names.shuffled()))
    }

    @Test fun `never picks another file to delete`() {
        assertEquals(emptyList<String>(), filesToDelete(listOf("photo.json", "carga-backup-2027-01-01 (1).json", "carga-backup.json"), keep = 0))
    }

    @Test fun `saves the copy in its folder`() {
        assertTrue(BackupFolder(context).save(day1, "one"))
        assertEquals(mapOf("Download/Carga/$day1" to "one"), downloads.visible())
    }

    @Test fun `a day has one file with the newest content`() {
        BackupFolder(context).save(day1, "one")
        assertTrue(BackupFolder(context).save(day1, "two"))
        assertEquals(mapOf("Download/Carga/$day1" to "two"), downloads.visible())
        assertEquals(1, downloads.rows.size)
    }

    @Test fun `a copy that fails keeps the earlier one and leaves nothing behind`() {
        BackupFolder(context).save(day1, "one")
        downloads.full = true
        assertFalse(BackupFolder(context).save(day1, "two"))
        assertEquals(mapOf("Download/Carga/$day1" to "one"), downloads.visible())
        assertEquals(1, downloads.rows.size)
    }

    @Test fun `old copies go away`() {
        for (day in 1..31) BackupFolder(context).save("carga-backup-2027-01-%02d.json".format(day), "$day")
        assertEquals(30, downloads.visible().size)
        assertFalse("Download/Carga/$day1" in downloads.visible())
    }
}
