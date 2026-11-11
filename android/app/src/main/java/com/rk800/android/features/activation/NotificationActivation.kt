package com.rk800.android.features.activation

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.rk800.android.MainActivity

object NotificationActivation {
    private const val CHANNEL_ID = "rk800_activation"
    private const val NOTIFICATION_ID = 8001

    fun publish(context: Context): Boolean {
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            manager.createNotificationChannel(NotificationChannel(CHANNEL_ID, "RK800 activation", NotificationManager.IMPORTANCE_LOW).apply {
                description = "User-controlled notification-shade entry to RK800"
            })
        }
        if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) return false
        val launch = Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        val pending = PendingIntent.getActivity(context, NOTIFICATION_ID, launch, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val notification = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setContentTitle("RK800 ready")
            .setContentText("Tap to activate the field console")
            .setContentIntent(pending)
            .addAction(android.R.drawable.ic_btn_speak_now, "ACTIVATE RK800", pending)
            .setAutoCancel(true)
            .setOngoing(false)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()
        return try {
            NotificationManagerCompat.from(context).notify(NOTIFICATION_ID, notification)
            true
        } catch (_: SecurityException) {
            false
        }
    }
}
