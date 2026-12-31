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
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.animation.DecelerateInterpolator
import android.view.animation.OvershootInterpolator
import android.webkit.JsResult
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.*
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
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
    private lateinit var launcherColumn: LinearLayout
    private lateinit var webContainer: LinearLayout
    private lateinit var webView: WebView
    private lateinit var webBarTitle: TextView
    private lateinit var discoveredBox: LinearLayout
    private lateinit var ipInput: EditText
    private lateinit var updateStatusText: TextView
    private lateinit var hostBtn: Button

    private var nsdHelper: NsdHelper? = null
    private var pendingApkFile: File? = null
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

        // CRITICAL for Android 15 (targetSdk 35) edge-to-edge: pad system bars & keyboard cleanly!
        ViewCompat.setOnApplyWindowInsetsListener(rootFrame) { view, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime()
            )
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }

        launcherScroll = buildLauncherView()
        webContainer = buildWebViewContainer()
        webContainer.visibility = View.GONE

        rootFrame.addView(launcherScroll)
        rootFrame.addView(webContainer)
        setContentView(rootFrame)

        // Clear WebView cache automatically after an app auto-update
        val lastVer = prefs.getInt("last_version_code", -1)
        if (lastVer != BuildConfig.VERSION_CODE) {
            webView.clearCache(true)
            prefs.edit().putInt("last_version_code", BuildConfig.VERSION_CODE).apply()
        }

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

        animateLauncherEntrance()
        startNsdDiscovery()
        checkUpdates(silent = true)
    }

    override fun onResume() {
        super.onResume()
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

    private fun animateLauncherEntrance() {
        for (i in 0 until launcherColumn.childCount) {
            val child = launcherColumn.getChildAt(i)
            child.alpha = 0f
            child.translationY = dp(24).toFloat()
            child.animate()
                .alpha(1f)
                .translationY(0f)
                .setStartDelay(i * 65L)
                .setDuration(380L)
                .setInterpolator(DecelerateInterpolator(1.8f))
                .start()
        }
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

    private fun cardDrawable(fill: Int = colCard, radiusDp: Int = 12, strokeColor: Int = colInk): GradientDrawable =
        GradientDrawable().apply {
            setColor(fill)
            cornerRadius = dp(radiusDp).toFloat()
            setStroke(dp(2), strokeColor)
        }

    private fun buildLauncherView(): ScrollView {
        val scroll = ScrollView(this).apply {
            isFillViewport = true
            setBackgroundColor(colPaper)
        }
        launcherColumn = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(18), dp(20), dp(18), dp(28))
        }

        // 1. Header Card
        val header = makeCard(colCard).apply {
            addView(makeKicker("HELYI HÁLÓZATI GYŰJTEMÉNY · v${BuildConfig.VERSION_NAME}", colVermilion))
            addView(TextView(this@MainActivity).apply {
                text = "Háziszabály"
                textSize = 32f
                typeface = Typeface.SERIF
                setTypeface(typeface, Typeface.BOLD)
                setTextColor(colInk)
                setPadding(0, dp(4), 0, dp(6))
            })
            addView(TextView(this@MainActivity).apply {
                text = "14 teljes magyar társasjáték (3 UNO kártyajáték + 11 buli- és blöffjáték) beépítve az appba — PC nélkül indíthatsz szobát, és iPhone-ról is csatlakozhatnak QR-kóddal!"
                textSize = 14f
                setTextColor(colSoft)
            })
        }
        launcherColumn.addView(header, lpMatchWrap(bottom = 14))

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
            hostBtn = makeButton("Szoba indítása ezen a telefonon", colVermilion, Color.WHITE) {
                startLocalHostAndOpen()
            }
            addView(hostBtn)
        }
        launcherColumn.addView(hostCard, lpMatchWrap(bottom = 14))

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
        launcherColumn.addView(joinCard, lpMatchWrap(bottom = 14))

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
        launcherColumn.addView(updateCard, lpMatchWrap(bottom = 10))

        scroll.addView(launcherColumn)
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

        val bar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setBackgroundColor(colInk)
            setPadding(dp(10), dp(7), dp(10), dp(7))
        }
        val backBtn = TextView(this).apply {
            text = "← Főmenü"
            setTextColor(Color.WHITE)
            textSize = 13.5f
            setTypeface(null, Typeface.BOLD)
            setPadding(dp(6), dp(6), dp(12), dp(6))
            setOnClickListener { confirmReturnToLauncher() }
        }
        val reloadBtn = TextView(this).apply {
            text = "↻"
            setTextColor(Color.WHITE)
            textSize = 16f
            setTypeface(null, Typeface.BOLD)
            setPadding(dp(8), dp(4), dp(8), dp(4))
            setOnClickListener { webView.reload() }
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
        bar.addView(reloadBtn)
        bar.addView(webBarTitle)
        box.addView(bar, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))

        webView = WebView(this).apply {
            setBackgroundColor(colPaper)
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            settings.mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
            settings.cacheMode = WebSettings.LOAD_NO_CACHE
            webViewClient = object : WebViewClient() {
                override fun onReceivedError(
                    view: WebView?,
                    request: WebResourceRequest?,
                    error: WebResourceError?
                ) {
                    if (request?.isForMainFrame == true) {
                        val desc = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) error?.description else "Kapcsolati hiba"
                        Toast.makeText(
                            this@MainActivity,
                            "Nem érhető el a szerver ($desc). Ellenőrizd a Wi-Fi-t!",
                            Toast.LENGTH_LONG
                        ).show()
                    }
                }
            }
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
        hostBtn.isEnabled = false
        hostBtn.text = "Szerver indítása…"
        LanGameService.start(this)

        scope.launch {
            var tries = 0
            while (!LanGameService.isServerRunning && LanGameService.lastError == null && tries < 40) {
                delay(125)
                tries++
            }
            hostBtn.isEnabled = true
            hostBtn.text = "Szoba indítása ezen a telefonon"

            if (!LanGameService.isServerRunning) {
                val err = LanGameService.lastError ?: "Időtúllépés a helyi szerver indításánál."
                AlertDialog.Builder(this@MainActivity)
                    .setTitle("Szerver indítási hiba")
                    .setMessage(err)
                    .setPositiveButton("OK", null)
                    .show()
                return@launch
            }

            val ip = withContext(Dispatchers.IO) { LanUtils.getPrimaryLanIp() }
            val port = LanGameService.activePort
            openGameUrl("http://127.0.0.1:$port", "Wi-Fi: http://$ip:$port")
        }
    }

    private fun openGameUrl(url: String, barLabel: String) {
        isInWebMode = true
        webBarTitle.text = barLabel
        launcherScroll.visibility = View.GONE
        webContainer.alpha = 0f
        webContainer.visibility = View.VISIBLE
        webContainer.animate().alpha(1f).setDuration(220L).start()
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
                animateLauncherEntrance()
            }
            .apply {
                if (LanGameService.isServerRunning) {
                    setNeutralButton("Szerver leállítása") { _, _ ->
                        LanGameService.stop(this@MainActivity)
                        isInWebMode = false
                        webView.loadUrl("about:blank")
                        webContainer.visibility = View.GONE
                        launcherScroll.visibility = View.VISIBLE
                        animateLauncherEntrance()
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

    @SuppressLint("ClickableViewAccessibility")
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
            setOnTouchListener { v, ev ->
                when (ev.action) {
                    MotionEvent.ACTION_DOWN -> v.animate().scaleX(0.965f).scaleY(0.965f).setDuration(80).start()
                    MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL ->
                        v.animate().scaleX(1f).scaleY(1f).setDuration(150).setInterpolator(OvershootInterpolator()).start()
                }
                false
            }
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
