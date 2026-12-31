package hu.haziszabaly.app.server

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import hu.haziszabaly.app.MainActivity
import hu.haziszabaly.app.R
import hu.haziszabaly.app.net.LanUtils
import hu.haziszabaly.app.net.NsdHelper

class LanGameService : Service() {

    companion object {
        const val PORT = 3000
        private const val CHANNEL_ID = "haziszabaly_host_channel"
        private const val NOTIF_ID = 1001

        @Volatile
        var isServerRunning: Boolean = false
            private set

        fun start(context: Context) {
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

    private var server: EmbeddedServer? = null
    private var nsdHelper: NsdHelper? = null

    override fun onCreate() {
        super.onCreate()
        createChannel()
        startForeground(NOTIF_ID, buildNotification())
        try {
            val srv = EmbeddedServer(applicationContext, PORT)
            srv.start()
            server = srv
            isServerRunning = true

            nsdHelper = NsdHelper(applicationContext).also {
                it.registerHostService(PORT)
            }
        } catch (_: Exception) {
            isServerRunning = false
            stopSelf()
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        return START_STICKY
    }

    override fun onDestroy() {
        nsdHelper?.unregisterHostService()
        nsdHelper = null
        server?.stop()
        server = null
        isServerRunning = false
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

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

    private fun buildNotification(): Notification {
        val ip = LanUtils.getPrimaryLanIp()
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
            .setContentText("Csatlakozás Wi-Fi-n: http://$ip:$PORT")
            .setOngoing(true)
            .setContentIntent(pi)
            .build()
    }
}
