package com.dropalert

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate

class MainActivity : ReactActivity() {

  companion object {
    const val EXTRA_STOP_SIREN = "dropalert_stop_siren"
    const val EXTRA_OPEN_MAP_URI = "dropalert_open_map_uri"
    const val EXTRA_MAP_LAT = "dropalert_map_lat"
    const val EXTRA_MAP_LNG = "dropalert_map_lng"
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    handleNotificationIntent(intent)
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    handleNotificationIntent(intent)
  }

  private fun handleNotificationIntent(incoming: Intent?) {
    if (incoming == null) return
    if (incoming.getBooleanExtra(EXTRA_STOP_SIREN, false)) {
      AmbulanceSirenController.stopAll(this)
      incoming.removeExtra(EXTRA_STOP_SIREN)
    }
    val mapUri = incoming.getStringExtra(EXTRA_OPEN_MAP_URI)
    if (!mapUri.isNullOrBlank()) {
      val lat = incoming.getDoubleExtra(EXTRA_MAP_LAT, 0.0)
      val lng = incoming.getDoubleExtra(EXTRA_MAP_LNG, 0.0)
      incoming.removeExtra(EXTRA_OPEN_MAP_URI)
      try {
        startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(mapUri)))
      } catch (_: Exception) {
        try {
          val fallback = "https://www.google.com/maps/search/?api=1&query=$lat,$lng"
          startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(fallback)))
        } catch (_: Exception) {
          // Ignore if no map/browser handler exists
        }
      }
    }
  }

  /**
   * Returns the name of the main component registered from JavaScript. This is used to schedule
   * rendering of the component.
   */
  override fun getMainComponentName(): String = "DropAlert"

  /**
   * Returns the instance of the [ReactActivityDelegate]. We use [DefaultReactActivityDelegate]
   * which automatically links with the Application's ReactHost.
   */
  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled)
}
