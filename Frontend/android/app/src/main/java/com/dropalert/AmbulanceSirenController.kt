package com.dropalert

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import androidx.core.app.NotificationCompat

/**
 * Shared thread-safe controller for playing/stopping the looping ambulance siren
 * and posting/dismissing the actionable lockscreen/background emergency notification.
 */
object AmbulanceSirenController {
  const val VISUAL_CHANNEL_ID = "dropalert_ambulance_visual_v1"
  const val ALERT_NOTIFICATION_ID = 9112
  const val ACTION_STOP_SIREN = "com.dropalert.ACTION_STOP_AMBULANCE_SIREN"

  private val lock = Any()
  private var mediaPlayer: MediaPlayer? = null
  private var wakeLock: PowerManager.WakeLock? = null

  fun startSiren(context: Context, loop: Boolean = true): Boolean {
    val appCtx = context.applicationContext
    return try {
      stopSirenOnly()
      acquireBriefWakeLock(appCtx)

      val sirenUri = Uri.parse("android.resource://${appCtx.packageName}/${R.raw.ambulance_siren}")
      val player = MediaPlayer().apply {
        setAudioAttributes(
          AudioAttributes.Builder()
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .setUsage(AudioAttributes.USAGE_ALARM)
            .build()
        )
        setDataSource(appCtx, sirenUri)
        isLooping = loop
        setOnCompletionListener { mp ->
          if (!mp.isLooping) {
            stopSirenOnly()
          }
        }
        setOnErrorListener { _, _, _ ->
          stopSirenOnly()
          true
        }
        prepare()
        start()
      }

      synchronized(lock) {
        mediaPlayer = player
      }
      true
    } catch (e: Exception) {
      android.util.Log.w("AmbulanceSirenCtrl", "startSiren failed: ${e.message}")
      stopSirenOnly()
      false
    }
  }

  fun stopAll(context: Context) {
    stopSirenOnly()
    try {
      val manager = context.applicationContext.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
      manager?.cancel(ALERT_NOTIFICATION_ID)
    } catch (_: Exception) {
      // Ignore
    }
  }

  fun stopSirenOnly() {
    synchronized(lock) {
      try {
        mediaPlayer?.let { mp ->
          if (mp.isPlaying) {
            mp.stop()
          }
          mp.release()
        }
      } catch (_: Exception) {
        // Ignore release errors
      } finally {
        mediaPlayer = null
      }

      try {
        if (wakeLock?.isHeld == true) {
          wakeLock?.release()
        }
      } catch (_: Exception) {
        // Ignore
      } finally {
        wakeLock = null
      }
    }
  }

  fun showIncomingAlertNotification(
    context: Context,
    title: String,
    body: String,
    severity: String?,
    locationText: String?,
    latitude: String?,
    longitude: String?
  ) {
    val appCtx = context.applicationContext
    ensureVisualChannel(appCtx)

    val manager = appCtx.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return

    val openAppIntent = Intent(appCtx, MainActivity::class.java).apply {
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
      putExtra(MainActivity.EXTRA_STOP_SIREN, true)
    }
    val contentPendingIntent = PendingIntent.getActivity(
      appCtx,
      201,
      openAppIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    val stopIntent = Intent(appCtx, AmbulanceAlertActionReceiver::class.java).apply {
      action = ACTION_STOP_SIREN
    }
    val stopPendingIntent = PendingIntent.getBroadcast(
      appCtx,
      202,
      stopIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    val fullMessage = buildString {
      append(body)
      if (!severity.isNullOrBlank()) {
        append(" [Severity: ").append(severity).append("]")
      }
      if (!locationText.isNullOrBlank() && !body.contains(locationText)) {
        append("\nLocation: ").append(locationText)
      }
    }

    val builder = NotificationCompat.Builder(appCtx, VISUAL_CHANNEL_ID)
      .setContentTitle(title)
      .setContentText(fullMessage)
      .setStyle(NotificationCompat.BigTextStyle().bigText(fullMessage))
      .setSmallIcon(R.mipmap.ic_launcher)
      .setPriority(NotificationCompat.PRIORITY_MAX)
      .setCategory(NotificationCompat.CATEGORY_ALARM)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setAutoCancel(true)
      .setSilent(true)
      .setContentIntent(contentPendingIntent)
      .setDeleteIntent(stopPendingIntent)
      .addAction(0, "STOP SIREN", stopPendingIntent)

    val lat = latitude?.toDoubleOrNull()
    val lng = longitude?.toDoubleOrNull()
    if (lat != null && lng != null) {
      val mapUri = "geo:0,0?q=$lat,$lng(${Uri.encode("DropAlert Emergency Location")})"
      val openMapIntent = Intent(appCtx, MainActivity::class.java).apply {
        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
        putExtra(MainActivity.EXTRA_STOP_SIREN, true)
        putExtra(MainActivity.EXTRA_OPEN_MAP_URI, mapUri)
        putExtra(MainActivity.EXTRA_MAP_LAT, lat)
        putExtra(MainActivity.EXTRA_MAP_LNG, lng)
      }
      val mapPendingIntent = PendingIntent.getActivity(
        appCtx,
        203,
        openMapIntent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
      builder.addAction(0, "OPEN MAP", mapPendingIntent)
    }

    manager.notify(ALERT_NOTIFICATION_ID, builder.build())
  }

  private fun ensureVisualChannel(context: Context) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
      if (manager.getNotificationChannel(VISUAL_CHANNEL_ID) != null) return

      val channel = NotificationChannel(
        VISUAL_CHANNEL_ID,
        "DropAlert Live Siren Alerts",
        NotificationManager.IMPORTANCE_HIGH
      ).apply {
        description = "High-priority visual alert paired with immediate ambulance siren"
        enableLights(true)
        enableVibration(true)
        vibrationPattern = longArrayOf(0, 800, 400, 800, 400, 800)
        setSound(null, null)
        lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
      }
      manager.createNotificationChannel(channel)
    }
  }

  private fun acquireBriefWakeLock(context: Context) {
    try {
      val pm = context.getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return
      if (wakeLock?.isHeld == true) return
      wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "DropAlert::SirenWakeLock").apply {
        setReferenceCounted(false)
        acquire(60 * 1000L)
      }
    } catch (_: Exception) {
      // Ignore
    }
  }
}
