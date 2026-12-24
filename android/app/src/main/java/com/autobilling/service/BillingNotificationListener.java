package com.autobilling.service;

import android.app.Notification;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import android.util.Log;

public class BillingNotificationListener extends NotificationListenerService {
    private static final String TAG = "AutoBilling-Notif";

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        String pkg = sbn.getPackageName();
        if (!PaymentRecognizer.WECHAT.equals(pkg) && !PaymentRecognizer.ALIPAY.equals(pkg)) return;
        Notification notification = sbn.getNotification();
        Bundle extras = notification.extras;
        if (extras == null || (notification.flags & Notification.FLAG_GROUP_SUMMARY) != 0
                || extras.containsKey(Notification.EXTRA_MESSAGES)) return;
        String title = extras.getCharSequence(Notification.EXTRA_TITLE, "").toString();
        String text = extras.getCharSequence(Notification.EXTRA_TEXT, "").toString();
        String expanded = extras.getCharSequence(Notification.EXTRA_BIG_TEXT, "").toString();
        if (!expanded.isEmpty() && !expanded.equals(text)) text += "\n" + expanded;
        if (title.length() + text.length() > 8192) return;
        PaymentRecognizer.Payment payment = PaymentRecognizer.notification(pkg, title, text);
        if (payment == null) return;
        PaymentBroadcast.send(this, payment, "notification", "", "",
                sbn.getKey() + ":" + sbn.getPostTime(), sbn.getPostTime());
    }

    @Override
    public void onListenerConnected() {
        super.onListenerConnected();
        Log.i(TAG, "Notification listener connected");
    }

    @Override
    public void onListenerDisconnected() {
        Log.w(TAG, "Notification listener disconnected, requesting rebind");
        try {
            requestRebind(new android.content.ComponentName(this, BillingNotificationListener.class));
        } catch (Exception e) {
            Log.w(TAG, "Could not request rebind", e);
        }
    }

}
