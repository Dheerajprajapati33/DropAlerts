package com.dropalert

import android.app.ActivityManager
import android.app.KeyguardManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.PowerManager

/**
 * Intercepts high-priority data-only FCM pushes upon arrival so the ambulance siren
 * plays IMMEDIATELY in background, lockscreen, or killed state without waiting for a user tap.
 */
class DropAlertPushReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    val extras = intent?.extras ?: return
    val messageType = intent.getStringExtra("message_type")
    if (messageType != null && messageType != "gcm") return
    if (intent.getStringExtra("google.message_id") == null) return

    val type = extras.getString("type") ?: return

    if (type == "FALL_CANCELLED" || type == "ALERT_CANCELLED") {
      AmbulanceSirenController.stopAll(context)
      return
    }

    if (type != "FALL_ALERT" && type != "EMERGENCY_SOS" && type != "NEARBY_SOS") {
      return
    }

    // When the app UI is actively visible on screen, AppNavigator handles the popup + siren
    if (isAppVisibleToUser(context)) {
      return
    }

    val title = extras.getString("title")
      ?: if (type == "NEARBY_SOS") "Nearby Emergency: Fall Detected!" else "Fall Detected!"
    val body = extras.getString("body")
      ?: extras.getString("message")
      ?: "Emergency fall alert received. Check immediately."

    AmbulanceSirenController.startSiren(context, loop = true)
    AmbulanceSirenController.showIncomingAlertNotification(
      context = context,
      title = title,
      body = body,
      severity = extras.getString("severity"),
      locationText = extras.getString("location") ?: extras.getString("approxLocation"),
      latitude = extras.getString("latitude"),
      longitude = extras.getString("longitude")
    )
  }

  private fun isAppVisibleToUser(context: Context): Boolean {
    return try {
      val pm = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
      val km = context.getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager
      if (pm != null && !pm.isInteractive) return false
      if (km != null && km.isKeyguardLocked) return false

      val am = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager ?: return false
      val pkg = context.packageName
      am.runningAppProcesses?.any {
        it.processName == pkg &&
          it.importance == ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND
      } ?: false
    } catch (_: Exception) {
      false
    }
  }
}
