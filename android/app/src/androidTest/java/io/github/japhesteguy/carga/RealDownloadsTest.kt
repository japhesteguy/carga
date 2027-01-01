package io.github.japhesteguy.carga

import android.provider.MediaStore.Downloads
import android.provider.MediaStore.MediaColumns.DISPLAY_NAME
import android.provider.MediaStore.MediaColumns.RELATIVE_PATH
import android.provider.MediaStore.MediaColumns._ID
import android.content.ContentUris
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

/** BackupFolder with the real Downloads of an emulator. */
@RunWith(AndroidJUnit4::class)
class RealDownloadsTest {
    private val context = InstrumentationRegistry.getInstrumentation().targetContext

    private fun files(): Map<String, Long> = buildMap {
        context.contentResolver.query(Downloads.EXTERNAL_CONTENT_URI, arrayOf(_ID, DISPLAY_NAME), "$RELATIVE_PATH = ?", arrayOf("Download/Carga/"), null)!!
            .use { while (it.moveToNext()) put(it.getString(1), it.getLong(0)) }
    }
    private fun uri(name: String) = ContentUris.withAppendedId(Downloads.EXTERNAL_CONTENT_URI, files().getValue(name))

    @Before @After fun empty() { for (name in files().keys) context.contentResolver.delete(uri(name), null, null) }

    @Test fun oneFilePerDayWithTheNewestContent() {
        val name = "carga-backup-2027-01-01.json"
        assertTrue(BackupFolder(context).save(name, "one"))
        assertTrue(BackupFolder(context).save(name, "two"))
        assertEquals(setOf(name), files().keys)
        assertEquals("two", context.contentResolver.openInputStream(uri(name))!!.use { it.reader().readText() })
    }

    @Test fun thirtyDaysAreKept() {
        for (day in 1..31) assertTrue(BackupFolder(context).save("carga-backup-2027-01-%02d.json".format(day), "$day"))
        assertEquals(30, files().size)
        assertTrue("carga-backup-2027-01-01.json" !in files())
    }
}
