package com.autobilling.receiver;

import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import android.util.AtomicFile;
import java.io.*;
import java.util.UUID;
import org.json.*;

final class CaptureQueue extends SQLiteOpenHelper {
    private final AtomicFile legacy;

    CaptureQueue(Context context) {
        super(context, "capture.db", null, 1);
        legacy = new AtomicFile(new File(context.getFilesDir(), "captured_transactions.json"));
    }

    // SQLiteOpenHelper commits schema and legacy rows together before returning the database.
    @Override public void onCreate(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE inbox(id TEXT NOT NULL UNIQUE, payload TEXT NOT NULL)");
        db.execSQL("CREATE TABLE quarantine(id TEXT PRIMARY KEY, payload TEXT NOT NULL)");
        if (!legacy.getBaseFile().exists() && !new File(legacy.getBaseFile()+".bak").exists()) return;
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(legacy.openRead(), "UTF-8"))) {
            String line;
            while ((line = reader.readLine()) != null) {
                if (line.trim().isEmpty()) continue;
                try {
                    JSONObject item = new JSONObject(line);
                    String id = item.optString("id", "");
                    if (id.isEmpty() || !(item.opt("id") instanceof String)) throw new JSONException("id");
                    db.execSQL("INSERT INTO inbox VALUES (?,?)", new Object[]{id, item.toString()});
                } catch (JSONException | android.database.sqlite.SQLiteConstraintException badRow) {
                    String id = UUID.randomUUID().toString();
                    db.execSQL("INSERT INTO quarantine VALUES (?,?)", new Object[]{id, line});
                    db.execSQL("INSERT INTO inbox VALUES (?,?)", new Object[]{id, warning(id).toString()});
                }
            }
        } catch (IOException | JSONException e) {
            throw new IllegalStateException("旧队列迁移未完成", e);
        }
    }

    @Override public void onUpgrade(SQLiteDatabase db, int oldVersion, int newVersion) {
        throw new IllegalStateException("未知队列版本");
    }

    private JSONObject warning(String id) throws JSONException {
        return new JSONObject().put("id", id).put("queueError", "自动记账记录损坏，已隔离，请对照支付账单");
    }

    SQLiteDatabase open() {
        SQLiteDatabase db = getWritableDatabase();
        legacy.delete();
        return db;
    }

    JSONArray read() throws JSONException {
        SQLiteDatabase db = open();
        JSONArray result = new JSONArray();
        try (Cursor c = db.rawQuery("SELECT id,payload FROM inbox ORDER BY rowid", null)) {
            while (c.moveToNext()) {
                String id = c.getString(0);
                try {
                    result.put(new JSONObject(c.getString(1)).put("id", id));
                } catch (JSONException badRow) {
                    db.execSQL("INSERT OR REPLACE INTO quarantine VALUES (?,?)", new Object[]{id,c.getString(1)});
                    result.put(warning(id));
                }
            }
        }
        return result;
    }

    void acknowledge(JSONArray ids) throws JSONException {
        SQLiteDatabase db = open();
        db.beginTransaction();
        try {
            for (int i = 0; i < ids.length(); i++)
                db.delete("inbox", "id=?", new String[]{ids.getString(i)});
            db.setTransactionSuccessful();
        } finally {
            db.endTransaction();
        }
    }
}
