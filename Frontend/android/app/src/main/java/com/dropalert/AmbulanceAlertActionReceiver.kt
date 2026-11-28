package com.dropalert

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class AmbulanceAlertActionReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    if (intent?.action == AmbulanceSirenController.ACTION_STOP_SIREN) {
      AmbulanceSirenController.stopAll(context)
    }
  }
}
