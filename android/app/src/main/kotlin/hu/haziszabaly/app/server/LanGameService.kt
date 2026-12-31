package hu.haziszabaly.app.server

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.wifi.WifiManager
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import hu.haziszabaly.app.MainActivity
import hu.haziszabaly.app.R
import hu.haziszabaly.app.net.LanUtils
import hu.haziszabaly.app.net.NsdHelper
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

class LanGameService : Service() {

    companion object {
        const val DEFAULT_PORT = 3000
        private const val CHANNEL_ID = "haziszabaly_host_channel"
        private const val NOTIF_ID = 1001

        @Volatile
        var isServerRunning: Boolean = false
            private set

        @Volatile
        var activePort: Int = DEFAULT_PORT
            private set

        @Volatile
        var lastError: String? = null
            private set

        fun start(context: Context) {
            lastError = null
            val intent = Intent(context, LanGameService::class.java)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent)
            } else {
                context.startService(intent)
            }
        }

        fun stop(context: Context) {
            context.stopService(Intent(context, LanGameService::class.java))
        }
    }

    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var server: EmbeddedServer? = null
    private var nsdHelper: NsdHelper? = null
    private var wakeLock: PowerManager.WakeLock? = null
    private var wifiLock: WifiManager.WifiLock? = null

    override fun onCreate() {
        super.onCreate()
        createChannel()
        val initialNotif = buildNotification("Indítás…")
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ServiceCompat.startForeground(
                this,
                NOTIF_ID,
                initialNotif,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
            )
        } else {
            startForeground(NOTIF_ID, initialNotif)
        }

        // CRITICAL: Always bind Ktor CIO & enumerate LAN interfaces on Dispatchers.IO,
        // NEVER on Android's Main Thread (avoids NetworkOnMainThreadException!).
        serviceScope.launch {
            var started: EmbeddedServer? = null
            var chosenPort = DEFAULT_PORT
            var errMsg: String? = null

            for (candidatePort in listOf(3000, 3001, 3002, 8080)) {
                try {
                    val srv = EmbeddedServer(applicationContext, candidatePort)
                    srv.start()
                    started = srv
                    chosenPort = candidatePort
                    break
                } catch (e: Exception) {
                    errMsg = e.message ?: e.javaClass.simpleName
                }
            }

            if (started != null) {
                server = started
                activePort = chosenPort
                isServerRunning = true
                lastError = null
                acquireLocks()

                val ip = LanUtils.getPrimaryLanIp()
                updateNotification("Csatlakozás Wi-Fi-n: http://$ip:$chosenPort")

                try {
                    nsdHelper = NsdHelper(applicationContext).also {
                        it.registerHostService(chosenPort)
                    }
                } catch (_: Exception) {
                }
            } else {
                isServerRunning = false
                lastError = "Nem sikerült elindítani a helyi szervert: ${errMsg ?: "ismeretlen hiba"}"
                stopSelf()
            }
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        return START_STICKY
    }

    override fun onDestroy() {
        isServerRunning = false
        releaseLocks()
        nsdHelper?.unregisterHostService()
        nsdHelper = null
        val srv = server
        server = null
        serviceScope.launch {
            try {
                srv?.stop()
            } catch (_: Exception) {
            }
            serviceScope.cancel()
        }
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    @Suppress("DEPRECATION")
    private fun acquireLocks() {
        try {
            val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
            wakeLock = pm?.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Haziszabaly::LanServerLock")?.apply {
                setReferenceCounted(false)
                acquire(4 * 60 * 60 * 1000L) // max 4 hours safety cap
            }
            val wm = applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
            val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                WifiManager.WIFI_MODE_FULL_LOW_LATENCY
            } else {
                WifiManager.WIFI_MODE_FULL_HIGH_PERF
            }
            wifiLock = wm?.createWifiLock(mode, "Haziszabaly::WifiLock")?.apply {
                setReferenceCounted(false)
                acquire()
            }
        } catch (_: Exception) {
        }
    }

    private fun releaseLocks() {
        try {
            if (wakeLock?.isHeld == true) wakeLock?.release()
        } catch (_: Exception) {}
        wakeLock = null
        try {
            if (wifiLock?.isHeld == true) wifiLock?.release()
        } catch (_: Exception) {}
        wifiLock = null
    }

    private fun createChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val mgr = getSystemService(NotificationManager::class.java)
            val ch = NotificationChannel(
                CHANNEL_ID,
                "Háziszabály helyi játékszerver",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Életben tartja a Wi-Fi játékszervert, amíg a társaság játszik."
            }
            mgr.createNotificationChannel(ch)
        }
    }

    private fun updateNotification(text: String) {
        val mgr = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
        mgr?.notify(NOTIF_ID, buildNotification(text))
    }

    private fun buildNotification(subtitle: String): Notification {
        val openIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pi = PendingIntent.getActivity(
            this,
            0,
            openIntent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle("Háziszabály szerver aktív")
            .setContentText(subtitle)
            .setOngoing(true)
            .setContentIntent(pi)
            .build()
    }
}
