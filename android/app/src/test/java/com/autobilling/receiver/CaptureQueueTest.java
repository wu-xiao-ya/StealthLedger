package com.autobilling.receiver;

import android.content.Context;
import java.io.File;
import java.io.FileOutputStream;
import org.json.JSONArray;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 33, manifest = Config.NONE)
public class CaptureQueueTest {
    @Test public void migrationAndAckAreRestartSafe() throws Exception {
        Context context = RuntimeEnvironment.getApplication();
        File file = new File(context.getFilesDir(), "captured_transactions.json");
        try (FileOutputStream out = new FileOutputStream(file)) {
            out.write(("{\"id\":\"first\",\"amount\":1}\n{broken\n" +
                       "{\"id\":\"second\",\"amount\":2}\n").getBytes("UTF-8"));
        }
        CaptureQueue queue = new CaptureQueue(context);
        JSONArray first = queue.read();
        assertEquals(3, first.length());
        assertFalse(file.exists());
        assertTrue(first.getJSONObject(1).has("queueError"));
        assertEquals("second", first.getJSONObject(2).getString("id"));
        queue.close();
        queue = new CaptureQueue(context);
        assertEquals(first.toString(), queue.read().toString());
        queue.open().execSQL("INSERT INTO inbox VALUES ('later','{}')");
        JSONArray ids = new JSONArray();
        for (int i = 0; i < first.length(); i++) ids.put(first.getJSONObject(i).getString("id"));
        queue.acknowledge(ids);
        queue.acknowledge(ids);
        queue.close();
        queue = new CaptureQueue(context);
        JSONArray remaining = queue.read();
        assertEquals(1, remaining.length());
        assertEquals("later", remaining.getJSONObject(0).getString("id"));
        queue.close();
    }
}
