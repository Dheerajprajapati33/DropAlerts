package com.dropalert

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.media.AudioAttributes
import android.net.Uri
import android.os.Build
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost

class MainApplication : Application(), ReactApplication {

  override val reactHost: ReactHost by lazy {
    getDefaultReactHost(
      context = applicationContext,
      packageList =
        PackageList(this).packages.apply {
          // Packages that cannot be autolinked yet can be added manually here, for example:
          // add(MyReactNativePackage())
          add(MotionSensorPackage())
        },
    )
  }

  override fun onCreate() {
    super.onCreate()
    try {
      loadReactNative(this)
    } catch (e: Exception) {
      android.util.Log.e("MainApplication", "loadReactNative error: ${e.message}")
    }
    createAppNotificationChannels()
  }

  private fun createAppNotificationChannels() {
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val notificationManager = getSystemService(NotificationManager::class.java) ?: return
        val sirenUri = Uri.parse("android.resource://$packageName/${R.raw.ambulance_siren}")
        val audioAttributes = AudioAttributes.Builder()
          .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
          .setUsage(AudioAttributes.USAGE_ALARM)
          .build()

        val ambulanceChannel = NotificationChannel(
          "dropalert_ambulance_alert_v2",
          "Taavee Ambulance Emergency Alerts",
          NotificationManager.IMPORTANCE_HIGH
        ).apply {
          description = "Urgent ambulance siren alerts for fall detection and emergency SOS"
          enableLights(true)
          enableVibration(true)
          vibrationPattern = longArrayOf(0, 800, 400, 800, 400, 800)
          setSound(sirenUri, audioAttributes)
          lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
        }
        notificationManager.createNotificationChannel(ambulanceChannel)

        val emergencyChannel = NotificationChannel(
          "dropalert_emergency_alert_channel",
          "Taavee Emergency Alerts",
          NotificationManager.IMPORTANCE_HIGH
        ).apply {
          description = "Urgent alerts when a paired device detects a fall"
          enableLights(true)
          enableVibration(true)
          vibrationPattern = longArrayOf(0, 800, 400, 800, 400, 800)
          setSound(sirenUri, audioAttributes)
          lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
        }
        notificationManager.createNotificationChannel(emergencyChannel)

        val fallAlertsChannel = NotificationChannel(
          "fall_alerts",
          "Fall Detection Alerts",
          NotificationManager.IMPORTANCE_HIGH
        ).apply {
          description = "Push alerts from paired devices"
          enableLights(true)
          enableVibration(true)
          vibrationPattern = longArrayOf(0, 800, 400, 800, 400, 800)
          setSound(sirenUri, audioAttributes)
          lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
        }
        notificationManager.createNotificationChannel(fallAlertsChannel)

        val monitorChannel = NotificationChannel(
          "dropalert_fall_monitor_channel",
          "Fall Protection Monitoring",
          NotificationManager.IMPORTANCE_LOW
        ).apply {
          description = "Keeps motion sensors active to detect sudden drops and falls 24/7."
          setShowBadge(false)
        }
        notificationManager.createNotificationChannel(monitorChannel)
      }
    } catch (e: Exception) {
      android.util.Log.e("MainApplication", "createAppNotificationChannels error: ${e.message}")
    }
  }
}
