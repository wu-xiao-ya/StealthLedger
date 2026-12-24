package com.autobilling.service;

import android.content.Context;
import android.content.Intent;
import android.os.Bundle;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

final class PaymentBroadcast {
    static void send(Context context, PaymentRecognizer.Payment payment, String source, String pageId,
                     String session, String identity, long timestamp) {
        Date date = new Date(timestamp);
        Bundle data = new Bundle();
        data.putDouble("amount", payment.cents / 100.0);
        data.putString("merchant", payment.merchant);
        data.putString("date", new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(date));
        data.putString("time", new SimpleDateFormat("HH:mm:ss", Locale.US).format(date));
        data.putString("platform", payment.platform);
        data.putString("type", payment.type);
        data.putString("source", source);
        data.putString("pageId", pageId);
        data.putString("session", session);
        data.putString("external", payment.external);
        data.putString("confidence", payment.reason.isEmpty() ? "high" : "low");
        data.putString("reason", payment.reason);
        data.putString("eventKey", PaymentRecognizer.digest(source + ":" + identity + ":" + payment.type
                + ":" + payment.cents + ":" + payment.external + ":" + payment.reason + ":" + payment.merchant));
        Intent intent = new Intent(BillingAccessibilityService.ACTION_TRANSACTION_CAPTURED);
        intent.setPackage(context.getPackageName());
        intent.putExtra(BillingAccessibilityService.EXTRA_TRANSACTION_DATA, data);
        context.sendBroadcast(intent);
    }
}
