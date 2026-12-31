package hu.haziszabaly.app

import android.Manifest
import android.annotation.SuppressLint
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.webkit.JsResult
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.*
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import hu.haziszabaly.app.net.DiscoveredHost
import hu.haziszabaly.app.net.LanUtils
import hu.haziszabaly.app.net.NsdHelper
import hu.haziszabaly.app.server.LanGameService
import hu.haziszabaly.app.updater.GitHubUpdater
import hu.haziszabaly.app.updater.ReleaseUpdate
import kotlinx.coroutines.*
import java.io.File

class MainActivity : AppCompatActivity() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private lateinit var rootFrame: FrameLayout
    private lateinit var launcherScroll: ScrollView
    private lateinit var webContainer: LinearLayout
    private lateinit var webView: WebView
    private lateinit var webBarTitle: TextView
    private lateinit var discoveredBox: LinearLayout
    private lateinit var ipInput: EditText
    private lateinit var updateStatusText: TextView

    private var nsdHelper: NsdHelper? = null
    private var pendingApkFile: File? = null
    private var latestUpdate: ReleaseUpdate? = null
    private var isInWebMode = false

    private val prefs by lazy { getSharedPreferences("haziszabaly_prefs", MODE_PRIVATE) }

    // Risograph palette matching styles.css
    private val colPaper = Color.parseColor("#F3ECE0")
    private val colCard = Color.parseColor("#FFFDF7")
    private val colInk = Color.parseColor("#181614")
    private val colSoft = Color.parseColor("#544E46")
    private val colVermilion = Color.parseColor("#D9422B")
    private val colCobalt = Color.parseColor("#1D4ED8")

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        requestNotificationPermissionIfNeeded()

        rootFrame = FrameLayout(this).apply {
            setBackgroundColor(colPaper)
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }

        launcherScroll = buildLauncherView()
        webContainer = buildWebViewContainer()
        webContainer.visibility = View.GONE

        rootFrame.addView(launcherScroll)
        rootFrame.addView(webContainer)
        setContentView(rootFrame)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (isInWebMode) {
                    if (webView.canGoBack()) {
                        webView.goBack()
                    } else {
                        confirmReturnToLauncher()
                    }
                } else {
                    finish()
                }
            }
        })

        startNsdDiscovery()
        checkUpdates(silent = true)
    }

    override fun onResume() {
        super.onResume()
        // If user just granted "Install unknown apps" permission, resume APK install automatically!
        val apk = pendingApkFile
        if (apk != null && apk.exists() && !GitHubUpdater.needsUnknownSourcesPermission(this)) {
            pendingApkFile = null
            GitHubUpdater.launchInstaller(this, apk)
        }
    }

    override fun onDestroy() {
        nsdHelper?.stopDiscovery()
        scope.cancel()
        super.onDestroy()
    }

    private fun requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED
            ) {
                ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.POST_NOTIFICATIONS), 101)
            }
        }
    }

    private fun dp(v: Int): Int =
        TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), resources.displayMetrics).toInt()

    private fun cardDrawable(fill: Int = colCard, radiusDp: Int = 12): GradientDrawable =
        GradientDrawable().apply {
            setColor(fill)
            cornerRadius = dp(radiusDp).toFloat()
            setStroke(dp(2), colInk)
        }

    private fun buildLauncherView(): ScrollView {
        val scroll = ScrollView(this).apply {
            isFillViewport = true
            setBackgroundColor(colPaper)
        }
        val col = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(18), dp(22), dp(18), dp(28))
        }

        // 1. Header Card
        val header = makeCard(colCard).apply {
            addView(makeKicker("HELYI HÁLÓZATI TÁRSASJÁTÉK · v${BuildConfig.VERSION_NAME}", colVermilion))
            addView(TextView(this@MainActivity).apply {
                text = "Háziszabály"
                textSize = 30f
                typeface = Typeface.SERIF
                setTypeface(typeface, Typeface.BOLD)
                setTextColor(colInk)
                setPadding(0, dp(4), 0, dp(6))
            })
            addView(TextView(this@MainActivity).apply {
                text = "11 magyar társasjáték (Törött telefon, Ki a legvalószínűbb?, Kamuszótár, Imposztor, Homlokra!, Kalapjáték, Csattanó, Fedősztori, Ráhangoló, Hamisítvány, Nyomás alatt) + Buli/Feles mód beépítve — PC nélkül is indíthatsz szobát, és iPhone-ról is csatlakozhatnak QR-kóddal!"
                textSize = 14f
                setTextColor(colSoft)
            })
        }
        col.addView(header, lpMatchWrap(bottom = 14))

        // 2. Host Locally Card (Phone acts as LAN server!)
        val hostCard = makeCard(colCard).apply {
            addView(makeKicker("JÁTÉK INDÍTÁSA PC NÉLKÜL", colVermilion))
            addView(TextView(this@MainActivity).apply {
                text = "Ez a telefon lesz a játékszerver"
                textSize = 18f
                typeface = Typeface.SERIF
                setTypeface(typeface, Typeface.BOLD)
                setTextColor(colInk)
                setPadding(0, dp(2), 0, dp(6))
            })
            addView(TextView(this@MainActivity).apply {
                text = "A többiek (Android appal vagy böngészővel, illetve iPhone Safari-val) ugyanazon a Wi-Fi-n vagy a telefonod hotspotján tudnak csatlakozni."
                textSize = 13.5f
                setTextColor(colSoft)
                setPadding(0, 0, 0, dp(12))
            })
            addView(makeButton("Szoba indítása ezen a telefonon", colVermilion, Color.WHITE) {
                startLocalHostAndOpen()
            })
        }
        col.addView(hostCard, lpMatchWrap(bottom = 14))

        // 3. Join Existing Host Card (Auto-discovered + Manual IP)
        val joinCard = makeCard(colCard).apply {
            addView(makeKicker("CSATLAKOZÁS MÁSIK HOSTHOZ", colCobalt))
            addView(TextView(this@MainActivity).apply {
                text = "Aktív asztalok a Wi-Fi-n:"
                textSize = 15f
                setTypeface(null, Typeface.BOLD)
                setTextColor(colInk)
                setPadding(0, dp(4), 0, dp(8))
            })
            discoveredBox = LinearLayout(this@MainActivity).apply {
                orientation = LinearLayout.VERTICAL
            }
            renderDiscoveredHosts(emptyList())
            addView(discoveredBox, lpMatchWrap(bottom = 12))

            addView(TextView(this@MainActivity).apply {
                text = "Vagy add meg a host IP-címét (pl. 192.168.1.42:3000):"
                textSize = 13f
                setTextColor(colSoft)
                setPadding(0, 0, 0, dp(6))
            })
            ipInput = EditText(this@MainActivity).apply {
                hint = "192.168.1.42:3000"
                setText(prefs.getString("last_host", ""))
                setSingleLine(true)
                textSize = 16f
                setTextColor(colInk)
                setHintTextColor(Color.parseColor("#8C8477"))
                background = cardDrawable(colPaper, 8)
                setPadding(dp(12), dp(10), dp(12), dp(10))
            }
            addView(ipInput, lpMatchWrap(bottom = 10))
            addView(makeButton("Csatlakozás a megadott címhez", colInk, Color.WHITE) {
                val raw = ipInput.text.toString().trim()
                if (raw.isEmpty()) {
                    Toast.makeText(this@MainActivity, "Add meg a szerver IP-címét!", Toast.LENGTH_SHORT).show()
                } else {
                    val url = normalizeHostUrl(raw)
                    prefs.edit().putString("last_host", raw).apply()
                    openGameUrl(url, "Csatlakozva: $raw")
                }
            })
        }
        col.addView(joinCard, lpMatchWrap(bottom = 14))

        // 4. GitHub Auto-Updater Card
        val updateCard = makeCard(colCard).apply {
            addView(makeKicker("GITHUB AUTO-UPDATER", colSoft))
            updateStatusText = TextView(this@MainActivity).apply {
                text = "Repó: ${BuildConfig.GITHUB_REPO} · Verzió: v${BuildConfig.VERSION_NAME}"
                textSize = 13f
                setTextColor(colSoft)
                setPadding(0, dp(2), 0, dp(10))
            }
            addView(updateStatusText)
            addView(makeButton("Frissítés ellenőrzése", colPaper, colInk) {
                checkUpdates(silent = false)
            })
        }
        col.addView(updateCard, lpMatchWrap(bottom = 10))

        scroll.addView(col)
        return scroll
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun buildWebViewContainer(): LinearLayout {
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(colPaper)
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        }

        // Compact native header bar so you can always see your Wi-Fi IP or return to launcher
        val bar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setBackgroundColor(colInk)
            setPadding(dp(10), dp(6), dp(10), dp(6))
        }
        val backBtn = TextView(this).apply {
            text = "← Főmenü"
            setTextColor(Color.WHITE)
            textSize = 13f
            setTypeface(null, Typeface.BOLD)
            setPadding(dp(6), dp(6), dp(10), dp(6))
            setOnClickListener { confirmReturnToLauncher() }
        }
        webBarTitle = TextView(this).apply {
            text = "Háziszabály"
            setTextColor(Color.parseColor("#F4C46A"))
            textSize = 12.5f
            typeface = Typeface.MONOSPACE
            gravity = Gravity.END
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        bar.addView(backBtn)
        bar.addView(webBarTitle)
        box.addView(bar, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))

        webView = WebView(this).apply {
            setBackgroundColor(colPaper)
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            settings.mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
            settings.cacheMode = WebSettings.LOAD_DEFAULT
            webViewClient = WebViewClient()
            webChromeClient = object : WebChromeClient() {
                override fun onJsConfirm(
                    view: WebView?,
                    url: String?,
                    message: String?,
                    result: JsResult
                ): Boolean {
                    AlertDialog.Builder(this@MainActivity)
                        .setTitle("Háziszabály")
                        .setMessage(message ?: "")
                        .setPositiveButton("Igen") { _, _ -> result.confirm() }
                        .setNegativeButton("Mégse") { _, _ -> result.cancel() }
                        .setOnCancelListener { result.cancel() }
                        .show()
                    return true
                }
            }
        }
        box.addView(webView, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        return box
    }

    private fun startLocalHostAndOpen() {
        LanGameService.start(this)
        scope.launch {
            // Wait briefly for embedded Ktor server to bind port 3000
            var tries = 0
            while (!LanGameService.isServerRunning && tries < 25) {
                delay(120)
                tries++
            }
            val ip = LanUtils.getPrimaryLanIp()
            openGameUrl("http://127.0.0.1:${LanGameService.PORT}", "Wi-Fi host: http://$ip:${LanGameService.PORT}")
        }
    }

    private fun openGameUrl(url: String, barLabel: String) {
        isInWebMode = true
        webBarTitle.text = barLabel
        launcherScroll.visibility = View.GONE
        webContainer.visibility = View.VISIBLE
        webView.loadUrl(url)
    }

    private fun confirmReturnToLauncher() {
        AlertDialog.Builder(this)
            .setTitle("Vissza a főmenübe?")
            .setMessage(
                if (LanGameService.isServerRunning) {
                    "A beépített Wi-Fi játékszerver fut ezen a telefonon. Leállítsam, vagy maradjon aktív?"
                } else {
                    "Biztosan visszalépsz a csatlakozási képernyőre?"
                }
            )
            .setPositiveButton("Vissza (szerver marad)") { _, _ ->
                isInWebMode = false
                webContainer.visibility = View.GONE
                launcherScroll.visibility = View.VISIBLE
            }
            .apply {
                if (LanGameService.isServerRunning) {
                    setNeutralButton("Szerver leállítása") { _, _ ->
                        LanGameService.stop(this@MainActivity)
                        isInWebMode = false
                        webView.loadUrl("about:blank")
                        webContainer.visibility = View.GONE
                        launcherScroll.visibility = View.VISIBLE
                    }
                }
            }
            .setNegativeButton("Mégse", null)
            .show()
    }

    private fun normalizeHostUrl(raw: String): String {
        var s = raw.trim()
        if (!s.startsWith("http://") && !s.startsWith("https://")) {
            s = "http://$s"
        }
        if (!Regex(":\\d+(/|$)").containsMatchIn(s.removePrefix("http://").removePrefix("https://"))) {
            s = "$s:3000"
        }
        return s
    }

    private fun startNsdDiscovery() {
        nsdHelper = NsdHelper(applicationContext).also { helper ->
            helper.startDiscovery { hosts ->
                runOnUiThread { renderDiscoveredHosts(hosts) }
            }
        }
    }

    private fun renderDiscoveredHosts(hosts: List<DiscoveredHost>) {
        discoveredBox.removeAllViews()
        if (hosts.isEmpty()) {
            discoveredBox.addView(TextView(this).apply {
                text = "Keresés a helyi Wi-Fi hálózaton… (indíts egy szobát másik telefonon, és itt megjelenik)"
                textSize = 13f
                setTextColor(Color.parseColor("#8C8477"))
            })
            return
        }
        for (h in hosts) {
            val btn = makeButton("${h.serviceName}  (${h.host}:${h.port})", colCobalt, Color.WHITE) {
                prefs.edit().putString("last_host", "${h.host}:${h.port}").apply()
                openGameUrl(h.url, "Csatlakozva: ${h.host}:${h.port}")
            }
            discoveredBox.addView(btn, lpMatchWrap(bottom = 8))
        }
    }

    private fun checkUpdates(silent: Boolean) {
        if (!silent) {
            updateStatusText.text = "Frissítések keresése a GitHubon…"
        }
        scope.launch {
            val result = GitHubUpdater.checkForUpdate()
            result.onSuccess { update ->
                if (update == null) {
                    updateStatusText.text = "Naprakész (v${BuildConfig.VERSION_NAME}) · ${BuildConfig.GITHUB_REPO}"
                    if (!silent) {
                        Toast.makeText(this@MainActivity, "A legfrissebb verziót használod (v${BuildConfig.VERSION_NAME})!", Toast.LENGTH_SHORT).show()
                    }
                } else {
                    latestUpdate = update
                    updateStatusText.text = "Új verzió érhető el: ${update.tagName} (jelenlegi: v${BuildConfig.VERSION_NAME})"
                    showUpdateDialog(update)
                }
            }.onFailure { err ->
                updateStatusText.text = "Repó: ${BuildConfig.GITHUB_REPO} · Verzió: v${BuildConfig.VERSION_NAME}"
                if (!silent) {
                    Toast.makeText(this@MainActivity, "Nem sikerült elérni a GitHubot: ${err.message}", Toast.LENGTH_LONG).show()
                }
            }
        }
    }

    private fun showUpdateDialog(update: ReleaseUpdate) {
        val sizeMb = if (update.apkSizeBytes > 0) " (%.1f MB)".format(update.apkSizeBytes / (1024.0 * 1024.0)) else ""
        AlertDialog.Builder(this)
            .setTitle("Új Háziszabály frissítés: ${update.tagName}")
            .setMessage("Jelenlegi verzió: v${BuildConfig.VERSION_NAME}\nÚj verzió: ${update.tagName}$sizeMb\n\n${update.releaseNotes}")
            .setPositiveButton("Letöltés és telepítés") { _, _ ->
                startDownloadAndInstall(update)
            }
            .setNegativeButton("Később", null)
            .show()
    }

    private fun startDownloadAndInstall(update: ReleaseUpdate) {
        val progressBar = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            isIndeterminate = false
            max = 100
            progress = 0
            setPadding(dp(20), dp(14), dp(20), dp(10))
        }
        val statusLabel = TextView(this).apply {
            text = "APK letöltése… 0%"
            setPadding(dp(20), dp(8), dp(20), 0)
        }
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            addView(statusLabel)
            addView(progressBar)
        }
        val dialog = AlertDialog.Builder(this)
            .setTitle("Frissítés letöltése (${update.tagName})")
            .setView(box)
            .setCancelable(false)
            .show()

        scope.launch {
            val res = GitHubUpdater.downloadApk(this@MainActivity, update) { pct ->
                progressBar.progress = pct
                statusLabel.text = "APK letöltése… $pct%"
            }
            dialog.dismiss()
            res.onSuccess { file ->
                if (GitHubUpdater.needsUnknownSourcesPermission(this@MainActivity)) {
                    pendingApkFile = file
                    AlertDialog.Builder(this@MainActivity)
                        .setTitle("Telepítési engedély szükséges")
                        .setMessage("Az Android kéri, hogy engedélyezd a Háziszabály számára az ismeretlen appok telepítését. Kapcsold be, majd lépj vissza!")
                        .setPositiveButton("Beállítások megnyitása") { _, _ ->
                            GitHubUpdater.openUnknownSourcesSettings(this@MainActivity)
                        }
                        .setNegativeButton("Mégse", null)
                        .show()
                } else {
                    GitHubUpdater.launchInstaller(this@MainActivity, file)
                }
            }.onFailure { err ->
                Toast.makeText(this@MainActivity, "Letöltés sikertelen: ${err.message}", Toast.LENGTH_LONG).show()
            }
        }
    }

    private fun makeCard(bg: Int): LinearLayout = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        background = cardDrawable(bg, 12)
        setPadding(dp(16), dp(16), dp(16), dp(16))
    }

    private fun makeKicker(label: String, color: Int): TextView = TextView(this).apply {
        text = label
        textSize = 11f
        typeface = Typeface.MONOSPACE
        setTypeface(typeface, Typeface.BOLD)
        setTextColor(color)
        letterSpacing = 0.08f
    }

    private fun makeButton(label: String, bg: Int, fg: Int, onClick: () -> Unit): Button =
        Button(this).apply {
            text = label
            isAllCaps = false
            textSize = 15f
            setTypeface(null, Typeface.BOLD)
            setTextColor(fg)
            background = cardDrawable(bg, 10)
            minimumHeight = dp(48)
            setPadding(dp(14), dp(10), dp(14), dp(10))
            setOnClickListener { onClick() }
        }

    private fun lpMatchWrap(bottom: Int = 0): LinearLayout.LayoutParams =
        LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ).apply {
            bottomMargin = dp(bottom)
        }
}
